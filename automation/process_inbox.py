#!/usr/bin/env python3
"""Traite la file privée. Les modifications sont publiées ensemble par le workflow Git."""
import argparse
import base64
import hashlib
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from convert_deals import read_boards, enrich, ResultsOnlyPBN, DupBoardCountMismatch

WINDOW=10*60*1000
DEFAULT_MIN_BOARDS=16
HERE=Path(__file__).resolve().parent

def read_json(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))

def write_json(path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

def normalized(name):
    stem=re.sub(r"\.(dup|pbn|dlm)$","",name,flags=re.I)
    return unicodedata.normalize("NFC",stem).strip().casefold()

def has_session_date(name):
    stem=re.sub(r"\.(dup|pbn|dlm|json)$","",name,flags=re.I)
    for m in re.finditer(r"(?<![0-9])([0-9]{4})[-_]?([0-9]{2})[-_]?([0-9]{2})(?![0-9])",stem):
        y,month,day=map(int,m.groups())
        if not 1900<=y<=2199:
            continue
        try:
            dt.date(y,month,day)
            return True
        except ValueError:
            pass
    return False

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
            if not isinstance(name,str) or not re.search(r"\.(dup|pbn|dlm)$",name,re.I):
                continue
            entries.append({"key":p.stem+":"+str(i),"received":received,"name":name,"data":attachment.get("data"),"filtered":attachment.get("filtered") is True})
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

class TooFewBoards(Exception):
    def __init__(self, count, minimum):
        self.count=count
        self.minimum=minimum
        super().__init__("Nombre de donnes inférieur au seuil d’import Gmail")

def minimum_boards(config):
    value=config.get("minBoards",DEFAULT_MIN_BOARDS)
    if type(value) is not int or not 1<=value<=40:
        raise ValueError("Seuil de donnes Gmail invalide")
    return value

def publish(root,entry,min_boards=DEFAULT_MIN_BOARDS):
    raw=base64.b64decode(entry["data"],validate=True)
    boards=read_boards(entry["name"],raw,allow_score_exports=True)
    # Compter les distributions réelles, pas les résultats, le nom ni les tags.
    # Filtrer avant le calcul DDS coûteux et avant toute publication.
    if len(boards)<min_boards:
        raise TooFewBoards(len(boards),min_boards)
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
        # Même convention de nommage que l'ancien filtre club/compétition
        # et le nom de séance MVT. Les imports manuels ne passent pas ici.
        competition=not bool(identity["date"])
        result={"competition": True} if competition else {}
        for number, row in data.items():
            ns=row.get("noteNs", row.get("note", ""))
            eo=row.get("noteEo", "")
            if competition:
                result[number]={**row, "noteN": ns, "noteS": ns, "noteE": eo, "noteO": eo}
            else:
                result[number]={**row, "noteNs": ns, "noteEo": eo}
                for field in ("noteN","noteS","noteE","noteO"):
                    result[number].pop(field,None)
        if identity["date"]:
            result["date"]=identity["date"]
        write_json(json_path,result)
    except Exception:
        pbn_path.unlink(missing_ok=True)
        json_path.unlink(missing_ok=True)
        raise
    return base, len(boards), identity['date']

# Only deliberately authored validation messages may enter the private diagnostic.
SAFE_ERRORS={
    "Format Deal invalide",
    "Quatre mains requises",
    "Quatre couleurs requises",
    "Treize cartes par main requises",
    "Carte invalide ou dupliquée",
    "Jeu incomplet",
    "Numéro hors capacité MVT (1 à 40)",
    "Donneur invalide",
    "Vulnérabilité invalide",
    "Donne PBN incomplète",
    "Tag PBN répété",
    "Donne PBN non reconnue",
    "Format DUP 156 octets non reconnu",
    "Numérotation DUP invalide",
    "Numérotation DUP contradictoire",
    "Nombre de donnes DUP incohérent",
    "Cartes DUP non numériques",
    "Cartes DUP incohérentes",
    "Contrôle DGE invalide",
    "BRI et DGE contradictoires",
    "Aucune donne ou numéros répétés",
    "En-tête DLM non reconnu",
    "Paramètre DLM manquant ou répété",
    "Plage DLM hors capacité MVT (1 à 40)",
    "DLM chiffré non pris en charge",
    "Donne ou compteur DLM répété",
    "Donne DLM incomplète ou illisible",
    "Checksum de donne DLM invalide",
    "Format non pris en charge",
    "PAR DDS absent",
    "Scores PAR incohérents",
    "Table DDS invalide",
    "Nom de publication invalide",
    "Nom de publication trop long",
    "Numéros de donnes divergents",
}
def failure_detail(err):
    if isinstance(err,DupBoardCountMismatch):
        return str(err)
    if isinstance(err,ValueError) and str(err) in SAFE_ERRORS:
        return str(err)
    return {
        "Error":"Encodage de la pièce jointe invalide",
        "CalledProcessError":"Échec de la transformation JSON",
        "OSError":"Erreur de lecture ou d’écriture",
        "JSONDecodeError":"Données JSON invalides",
    }.get(type(err).__name__,"Erreur du moteur : "+type(err).__name__)

# Input validation errors are deterministic for an immutable inbox attachment.
# Engine, IO and publication failures remain retryable. Explicit retry permits
# reprocessing after a parser correction; the original message stays in the ledger.
PERMANENT_INPUT_ERRORS = SAFE_ERRORS - {
    "PAR DDS absent", "Scores PAR incohérents", "Table DDS invalide",
    "Nom de publication invalide", "Nom de publication trop long",
    "Numéros de donnes divergents",
}

def permanent_failure(record):
    return record.get("status") == "failed" and (
        record.get("error") == "DupBoardCountMismatch" or
        record.get("errorDetail") in PERMANENT_INPUT_ERRORS
    )

def retry_token(root):
    path=root/"gmail-import/retry.json"
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None

def retry_requested(root,state,force=False):
    token=retry_token(root)
    return force or (token is not None and token!=state.get("retryToken"))

def pending_keys(root, force=False):
    config=read_json(root/"gmail-import/config.json",{})
    if config.get("enabled") is not True:
        return []
    activated=int(dt.datetime.fromisoformat(config["activatedAt"].replace("Z","+00:00")).timestamp()*1000)
    state=read_json(root/"gmail-import/state.json",{"entries":{}})
    force=retry_requested(root,state,force)
    return [e["key"] for e in collect(root,activated)
            if state["entries"].get(e["key"],{}).get("status") not in ("published","duplicate","filtered")
            and (force or not permanent_failure(state["entries"].get(e["key"],{})))]

def process(root, force=False):
    config=read_json(root/"gmail-import/config.json",{})
    if config.get("enabled") is not True:
        print("Import désactivé")
        return
    min_boards=minimum_boards(config)
    activated=int(dt.datetime.fromisoformat(config["activatedAt"].replace("Z","+00:00")).timestamp()*1000)
    state_path=root/"gmail-import/state.json"
    state=read_json(state_path,{"entries":{}})
    records=state["entries"]
    force=retry_requested(root,state,force)
    token=retry_token(root)
    if token is not None:
        state["retryToken"]=token
    entries=collect(root,activated)
    published=duplicates=failures=filtered=0
    eligible=[]
    for e in entries:
        previous=records.get(e["key"],{})
        status=previous.get("status")
        if status=="filtered":
            continue
        if status not in ("published","duplicate") and (e["filtered"] or (config.get("compsOnly") is True and has_session_date(e["name"]))):
            records[e["key"]]={"status":"filtered","name":e["name"],"received":e["received"]}
            filtered+=1
            continue
        eligible.append(e)
    for group in group_entries(eligible):
        existing=next((e for e in group if records.get(e["key"],{}).get("status")=="published"),None)
        if existing is None:
            for e in group:
                if not force and permanent_failure(records.get(e["key"],{})):
                    continue
                try:
                    base,count,date=publish(root,e,min_boards)
                except TooFewBoards as err:
                    records[e["key"]]={"status":"filtered","reason":"too-few-boards","boardCount":err.count,"minimumBoards":err.minimum,"name":e["name"],"received":e["received"]}
                    filtered+=1
                    continue
                except ResultsOnlyPBN:
                    records[e["key"]]={"status":"filtered","reason":"results-only-pbn","name":e["name"],"received":e["received"]}
                    filtered+=1
                    continue
                except Exception as err:
                    # Pas de contenu de donne, nom ni pièce jointe dans les logs.
                    records[e["key"]]={"status":"failed","error":type(err).__name__,"errorDetail":failure_detail(err),"name":e["name"],"received":e["received"]}
                    failures+=1
                    continue
                records[e["key"]]={"status":"published","base":base,"name":e["name"],"received":e["received"],"publishedAt":int(dt.datetime.now(dt.timezone.utc).timestamp()*1000),"notification":{"kind":"published","name":e["name"],"count":count,"date":date}}
                existing=e
                published+=1
                break
        if existing is None:
            # Une seule alerte par groupe, après la fenêtre de dédoublonnage.
            first=next((e for e in group if records.get(e["key"],{}).get("status")=="failed"),None)
            if first is not None:
                records[first["key"]]["notification"]={"kind":"failed","name":first["name"],"notBefore":first["received"]+WINDOW}
        if existing is not None:
            for e in group:
                if e["key"]!=existing["key"] and records.get(e["key"],{}).get("status") not in ("published","filtered"):
                    if records.get(e["key"],{}).get("status")!="duplicate":
                        duplicates+=1
                    records[e["key"]]={"status":"duplicate","of":existing["key"],"name":e["name"],"received":e["received"]}
    for e in entries:
        if e['key'] in records:
            records[e['key']].setdefault('name',e['name'])
            records[e['key']].setdefault('received',e['received'])
    if entries:
        write_json(state_path,state)
    print(f"Publications : {published} ; doublons : {duplicates} ; tentatives échouées : {failures} ; filtrés : {filtered}")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("root",type=Path)
    parser.add_argument("--probe",action="store_true")
    parser.add_argument("--retry-invalid",action="store_true")
    args=parser.parse_args()
    if args.probe:
        print(json.dumps(pending_keys(args.root.resolve(),args.retry_invalid)))
    else:
        process(args.root.resolve(),args.retry_invalid)

