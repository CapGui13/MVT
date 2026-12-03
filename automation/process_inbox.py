#!/usr/bin/env python3
"""Traite la file privée. Les modifications sont publiées ensemble par le workflow Git."""
import argparse
import base64
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from convert_deals import read_boards, enrich

WINDOW=10*60*1000
HERE=Path(__file__).resolve().parent

def read_json(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))

def write_json(path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

def normalized(name):
    stem=re.sub(r"\.(dup|pbn)$","",name,flags=re.I)
    return unicodedata.normalize("NFC",stem).strip().casefold()

def group_entries(entries):
    groups=[]
    by_name={}
    for entry in sorted(entries,key=lambda e:(e["received"],e["key"])):
        key=normalized(entry["name"])
        if not key:
            continue
        group=by_name.get(key)
        if group is None or entry["received"]-group[0]["received"]>WINDOW:
            group=[]
            groups.append(group)
            by_name[key]=group
        group.append(entry)
    return groups

def collect(root, activated):
    entries=[]
    for p in (root/"gmail-import/inbox").glob("*.json"):
        msg=read_json(p)
        received=msg["received"]
        if not isinstance(received,int) or received<activated:
            continue
        for i,attachment in enumerate(msg["files"]):
            name=attachment["name"]
            if not isinstance(name,str) or not re.search(r"\.(dup|pbn)$",name,re.I):
                continue
            entries.append({"key":p.stem+":"+str(i),"received":received,"name":name,"data":attachment["data"]})
    return entries

def choose_base(root,base):
    if not base.startswith("donnes") or not base or any(x in base for x in ("/","\\","\0")):
        raise ValueError("Nom de publication invalide")
    # Ne jamais écraser une publication manuelle ni un autre groupe de réception.
    taken={p.name.casefold() for p in root.iterdir()}
    suffix=1
    while True:
        candidate=base if suffix==1 else f"{base} ({suffix})"
        if len(candidate.encode("utf-8"))>230:
            raise ValueError("Nom de publication trop long")
        if all((candidate+ext).casefold() not in taken for ext in (".json",".pbn")):
            return candidate
        suffix+=1

def publish(root,entry):
    raw=base64.b64decode(entry["data"],validate=True)
    boards=read_boards(entry["name"],raw)
    pbn=enrich(boards)
    result=subprocess.run(["node",str(HERE/"mvt-json.cjs")],
        input=json.dumps({"name":entry["name"],"pbn":pbn,"count":len(boards)}),
        text=True,capture_output=True,check=True)
    parsed=json.loads(result.stdout)
    identity=parsed["identity"]
    data=parsed["data"]
    if {str(b.number) for b in boards}!=set(data):
        raise ValueError("Numéros de donnes divergents")
    base=choose_base(root,identity["base"])
    # Ces deux fichiers et le registre sont inclus dans le même commit.
    pbn_path=root/(base+".pbn")
    json_path=root/(base+".json")
    pbn_path.write_text(pbn,encoding="utf-8")
    try:
        # Conserver le format JSON existant : clés de donnes, avec métadonnée date si présente.
        result=dict(data)
        if identity["date"]:
            result["date"]=identity["date"]
        write_json(json_path,result)
    except Exception:
        pbn_path.unlink(missing_ok=True)
        json_path.unlink(missing_ok=True)
        raise
    return base, len(boards), identity['date']

def process(root):
    config=read_json(root/"gmail-import/config.json",{})
    if config.get("enabled") is not True:
        print("Import désactivé")
        return
    activated=int(dt.datetime.fromisoformat(config["activatedAt"].replace("Z","+00:00")).timestamp()*1000)
    state_path=root/"gmail-import/state.json"
    state=read_json(state_path,{"entries":{}})
    records=state["entries"]
    entries=collect(root,activated)
    published=duplicates=failures=0
    for group in group_entries(entries):
        existing=next((e for e in group if records.get(e["key"],{}).get("status")=="published"),None)
        if existing is None:
            for e in group:
                try:
                    base,count,date=publish(root,e)
                except Exception as err:
                    # Pas de contenu de donne, nom ni pièce jointe dans les logs.
                    records[e["key"]]={"status":"failed","error":type(err).__name__}
                    failures+=1
                    continue
                records[e["key"]]={"status":"published","base":base,"notification":{"kind":"published","name":e["name"],"count":count,"date":date}}
                existing=e
                published+=1
                break
        if existing is None:
            # Une seule alerte par groupe, après la fenêtre de dédoublonnage.
            first=group[0]
            records[first["key"]]["notification"]={"kind":"failed","name":first["name"],"notBefore":first["received"]+WINDOW}
        if existing is not None:
            for e in group:
                if e["key"]!=existing["key"] and records.get(e["key"],{}).get("status")!="published":
                    if records.get(e["key"],{}).get("status")!="duplicate":
                        duplicates+=1
                    records[e["key"]]={"status":"duplicate","of":existing["key"]}
    if entries:
        write_json(state_path,state)
    print(f"Publications : {published} ; doublons : {duplicates} ; tentatives échouées : {failures}")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("root",type=Path)
    args=parser.parse_args()
    process(args.root.resolve())
