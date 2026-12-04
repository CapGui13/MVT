#!/usr/bin/env python3
"""Private manual-import preview. Reuses the Gmail conversion engine, never publishes a session."""
import argparse
import base64
import json
from pathlib import Path
import re
import tempfile
import time

from convert_deals import read_boards, enrich
from process_inbox import failure_detail

MAX_BYTES = 512 * 1024
REQUEST_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

def convert(request):
    name = request["name"]
    data = request["data"]
    if not isinstance(name, str) or not re.fullmatch(r"[^/\\\x00-\x1f]{1,250}\.(pbn|dup|dlm)", name, re.I):
        raise ValueError("Format non pris en charge")
    if not isinstance(data, str) or len(data) > 4 * ((MAX_BYTES + 2) // 3):
        raise ValueError("Format non pris en charge")
    raw = base64.b64decode(data, validate=True)
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("Format non pris en charge")
    boards = read_boards(name, raw)
    return {"ok": True, "name": name, "count": len(boards), "pbn": enrich(boards)}

def process(root):
    inbox = root / "manual-import/requests"
    results = root / "manual-import/results"
    for path in sorted(inbox.glob("*.json")):
        if not REQUEST_ID.fullmatch(path.stem):
            continue
        dest = results / path.name
        if not dest.exists():
            try:
                request = json.loads(path.read_text(encoding="utf-8"))
                response = convert(request)
            except Exception as err:
                response = {"ok": False, "error": failure_detail(err)}
            results.mkdir(parents=True, exist_ok=True)
            dest.write_text(json.dumps(response, ensure_ascii=False) + "\n", encoding="utf-8")
        path.unlink()

def self_test():
    from convert_deals import read_pbn
    ranks = "AKQJT98765432"
    deal = f"N:{ranks}... .{ranks}.. ..{ranks}. ...{ranks}"
    pbn = f'[Board "1"]\n[Deal "{deal}"]\n'.encode()
    dup = b"".join(f"{n:02}".encode() for n in range(1,40)) + b" "*78
    dlm = b"[Document]\nFrom board=1\nTo board=1\nCrypto key=0\nDuplicates 01=0\nBoard 01=kigmklemgefppblonmfdgiimeb015\n"
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        queue = root / "manual-import/requests"
        queue.mkdir(parents=True)
        for i, (name, raw) in enumerate([("test.PBN",pbn),("test.DUP",dup),("test.DLM",dlm),("bad.dup",b"bad"),("bad.dlm",dlm.replace(b"015",b"016"))]):
            path = queue / f"00000000-0000-4000-8000-{i:012}.json"
            path.write_text(json.dumps({"name":name,"data":base64.b64encode(raw).decode()}))
        process(root)
        assert not list(queue.glob("*.json"))
        assert not list(root.glob("*.pbn")) and not list(root.glob("*.json"))
        values = [json.loads(p.read_text()) for p in sorted((root / "manual-import/results").glob("*.json"))]
        assert len(values)==5 and [v["ok"] for v in values]==[True,True,True,False,False]
        for v in values[:3]:
            assert v["count"]==1 and '[ParContract "' in v["pbn"] and '[OptimumResultTable "' in v["pbn"]
            assert len(read_pbn(v["pbn"].encode()))==1
        assert values[0]["pbn"]==values[1]["pbn"]
        assert values[4]["error"]=="Checksum de donne DLM invalide"
        process(root)
        assert len(list((root / "manual-import/results").glob("*.json")))==5
    print("Manual import: PBN, DUP, DLM, invalid inputs, no publication: OK")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root", type=Path, nargs="?")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.root:
        process(args.root.resolve())
    else:
        parser.error("root required")
