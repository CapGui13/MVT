import base64, json, pathlib, tempfile, unittest, sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"automation"))
from convert_deals import read_dup,read_pbn,read_dlm,valid_deal,enrich,ResultsOnlyPBN,DupBoardCountMismatch
from process_inbox import group_entries,process,has_session_date,failure_detail,minimum_boards,pending_keys
from unittest.mock import patch
DEAL="N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"
PBN=('[Board "1"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "'+DEAL+'"]\n').encode()
def dup():
    return b"".join(f"{n:02}".encode() for n in range(1,40))+b" "*68+b" "*10
class Test(unittest.TestCase):
    def test_safe_failure_detail(self):
        self.assertEqual(failure_detail(ValueError("Checksum de donne DLM invalide")),"Checksum de donne DLM invalide")
        self.assertNotIn("SECRET",failure_detail(ValueError("SECRET")))
    def test_incomplete_dup_range(self):
        # A complete record can be missing without breaking the 156-byte alignment.
        record=dup()[:146]+b"YN1  1 22 "
        raw=record*21
        with self.assertRaises(DupBoardCountMismatch) as cm:
            read_dup(raw)
        self.assertEqual(failure_detail(cm.exception),
                         "Nombre de donnes DUP incohérent : 21 présentes, 22 annoncées (n° 1 à 22)")
        self.assertEqual([b.number for b in read_dup(record*22)],list(range(1,23)))
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":16}))
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":"INCOMPLETE.dup","data":base64.b64encode(raw).decode()}]}))
            with patch("process_inbox.enrich") as solver:
                process(root)
                solver.assert_not_called()
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]["a:0"]
            self.assertEqual(state["status"],"failed")
            self.assertEqual(state["errorDetail"],failure_detail(cm.exception))
            self.assertFalse(list(root.glob("donnes*")))
    def test_permanent_failure_retry_policy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":16}))
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":"INCOMPLETE.dup","data":base64.b64encode(dup()[:146]+b"YN1  1 22 ").decode()}]}))
            self.assertEqual(pending_keys(root),["a:0"])
            process(root)
            self.assertEqual(pending_keys(root),[])
            with patch("process_inbox.publish",side_effect=AssertionError("permanent failure retried")) as publish:
                process(root)
                publish.assert_not_called()
            self.assertEqual(pending_keys(root,True),["a:0"])
            (inbox.parent/"retry.json").write_text('{"nonce":"new"}')
            self.assertEqual(pending_keys(root),["a:0"])
            process(root)
            self.assertEqual(pending_keys(root),[])
            # A different new attachment is eligible immediately.
            (inbox/"b.json").write_text(json.dumps({"received":1767225601000,"files":[{"name":"NEW.dup","data":base64.b64encode(dup()*16).decode()}]}))
            self.assertEqual(pending_keys(root),["b:0"])
    def test_formats(self):
        self.assertEqual(read_pbn(PBN),read_dup(dup()))
        with self.assertRaises(ValueError):read_dup(dup()[:-1])
        with self.assertRaises(ValueError):valid_deal(DEAL.replace("AKQJT98765432...","AKQJT9876543A..."))
    def test_dlm(self):
        # Published Children In Need sample, appendix B of DLM File Format.
        raw=b"[Document]\nFrom board=1\nTo board=1\nCrypto key=0\nDuplicates 01=0\nBoard 01=kigmklemgefppblonmfdgiimeb015\nBoard 02=unused\n"
        boards=read_dlm(raw)
        self.assertEqual(len(boards),1)
        self.assertEqual(boards[0].deal,"N:J7.AQ8.A52.T8643 T2.J976.K743.K52 AKQ9654.T.Q9.QJ9 83.K5432.JT86.A7")
        self.assertEqual(boards[0].number,1)
        self.assertEqual(read_pbn(enrich(boards).encode()),boards)
        for bad in (raw.replace(b"015",b"016"),raw.replace(b"To board=1",b"To board=41"),raw.replace(b"Crypto key=0",b"Crypto key=1"),raw.replace(b"To board=1",b"To board=2")):
            with self.assertRaises(ValueError):read_dlm(bad)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            files=[{"name":"DLMTEST.DLM","data":base64.b64encode(raw).decode()},{"name":"DLMTEST.pbn","data":base64.b64encode(enrich(boards).encode()).decode()}]
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":files}))
            process(root)
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual(state["a:0"]["status"],"published")
            self.assertEqual(state["a:1"]["status"],"duplicate")
            self.assertEqual(read_pbn((root/"donnes-nom-DLMTEST.pbn").read_bytes()),boards)
            self.assertEqual(len(list(root.glob("*.json"))),1)
            self.assertTrue(has_session_date("RDF20261203.DLM"))
    def test_40_boards(self):
        boards=read_dup(dup()*40)
        self.assertEqual([b.number for b in boards],list(range(1,41)))
        pbn=enrich(boards)
        self.assertEqual(read_pbn(pbn.encode()),boards)
        with self.assertRaises(ValueError):read_dup(dup()*41)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":"TEST40.dup","data":base64.b64encode(dup()*40).decode()}]}))
            process(root)
            data=json.loads((root/"donnes-nom-TEST40.json").read_text())
            self.assertEqual(set(data),{str(n) for n in range(1,41)} | {"competition"})
            self.assertIs(data["competition"], True)
            for n in range(1,41):
                row=data[str(n)]
                self.assertEqual(row["noteN"],row["noteS"])
                self.assertEqual(row["noteE"],row["noteO"])
                self.assertEqual(row["noteN"],row["noteNs"])
                self.assertEqual(row["noteE"],row["noteEo"])
            self.assertEqual(read_pbn((root/"donnes-nom-TEST40.pbn").read_bytes()),boards)
    def test_failure_notification(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            first=1767225600000
            for key,received in [("a",first),("b",first+1000)]:
                (inbox/(key+".json")).write_text(json.dumps({"received":received,"files":[{"name":"FAIL.dup","data":base64.b64encode(b"invalid").decode()}]}))
            process(root)
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual(state["a:0"]["notification"],{"kind":"failed","name":"FAIL.dup","notBefore":first+600000})
            self.assertEqual(state["a:0"]["errorDetail"],"Format DUP 156 octets non reconnu")
            self.assertNotIn("notification",state["b:0"])
            process(root)
            self.assertEqual(json.loads((inbox.parent/"state.json").read_text())["entries"],state)
    def test_comps_only(self):
        for name in ("RDF20261209#1.dup","RDF20260602A.DUP","tour-2024-02-29.pbn","2026_12_03.dup"):
            self.assertTrue(has_session_date(name),name)
        for name in ("FCSMP2S1.dup","seniormixte2.pbn","20260230.dup","1202612093.pbn"):
            self.assertFalse(has_session_date(name),name)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            config=inbox.parent/"config.json"
            settings={"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1,"compsOnly":True}
            config.write_text(json.dumps(settings))
            content=base64.b64encode(dup()).decode()
            files=[{"name":"RDF20261209#1.dup","filtered":True},
                   {"name":"RDF20260602A.DUP","data":content},
                   {"name":"FCSMP2S1.dup","data":content}]
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":files}))
            process(root)
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual([state["a:"+str(i)]["status"] for i in range(3)],["filtered","filtered","published"])
            self.assertNotIn("notification",state["a:0"])
            self.assertNotIn("notification",state["a:1"])
            self.assertEqual(len(list(root.glob("*.pbn"))),1)
            settings["compsOnly"]=False
            config.write_text(json.dumps(settings))
            (inbox/"b.json").write_text(json.dumps({"received":1767226201000,"files":[{"name":"RDF20261209#1.dup","data":content}]}))
            process(root)
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual([state[k]["status"] for k in ("a:0","a:1","b:0")],["filtered","filtered","published"])
            self.assertEqual(len(list(root.glob("*.pbn"))),2)
            club=json.loads((root/"donnes2026-12-09#1.json").read_text())
            self.assertNotIn("competition",club)
            self.assertEqual(club["date"],"2026-12-09")
            self.assertIn("noteNs",club["1"])
            self.assertIn("noteEo",club["1"])
            self.assertNotIn("noteN",club["1"])
            comp=json.loads((root/"donnes-nom-FCSMP2S1.json").read_text())
            self.assertIs(comp["competition"],True)
            self.assertNotIn("date",comp)
            self.assertIn("noteN",comp["1"])
    def test_score_exports(self):
        empty=b'[Board "2"]\r\n[Deal ""]\r\n[ScoreTable "PairId_NS;PairId_EW;Score_NS"]\r\n1 2 420\r\n'
        with self.assertRaises(ResultsOnlyPBN):
            read_pbn(empty,allow_score_exports=True)
        with self.assertRaises(ValueError):
            read_pbn(empty)  # manual import stays strict
        self.assertEqual(read_pbn(PBN+empty,allow_score_exports=True),read_pbn(PBN))
        with self.assertRaises(ValueError):
            read_pbn(empty.replace(b'[Deal ""]',b'[Deal "N:invalid"]'),allow_score_exports=True)
        with self.assertRaises(ValueError):
            read_pbn(b'[Board "1"]\n[Deal ""]\n',allow_score_exports=True)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            files=[("EMPTY.pbn",empty),("MIXED.pbn",PBN+empty),("SAME.pbn",empty),("SAME.dup",dup()),("BAD.pbn",empty),("BAD.dup",b"bad"),("INVALID.pbn",empty.replace(b'[Deal ""]',b'[Deal "N:invalid"]'))]
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":name,"data":base64.b64encode(raw).decode()} for name,raw in files]}))
            process(root)
            state_path=inbox.parent/"state.json"
            state=json.loads(state_path.read_text())["entries"]
            self.assertEqual([state["a:"+str(i)]["status"] for i in range(len(files))],["filtered","published","filtered","published","filtered","failed","failed"])
            for i in (0,2,4):
                self.assertNotIn("notification",state["a:"+str(i)])
                self.assertEqual(state["a:"+str(i)]["reason"],"results-only-pbn")
            self.assertEqual(state["a:1"]["notification"]["count"],1)
            self.assertEqual(state["a:3"]["notification"]["count"],1)
            self.assertEqual(state["a:5"]["notification"]["kind"],"failed")
            self.assertEqual(state["a:6"]["notification"]["kind"],"failed")
            self.assertEqual(len(list(root.glob("*.pbn"))),2)
            process(root)
            self.assertEqual(json.loads(state_path.read_text())["entries"],state)
    def test_minimum_gmail_boards(self):
        def pbn_n(n):
            return b"".join(PBN.replace(b'[Board "1"]',f'[Board "{i}"]'.encode())+b"\n" for i in range(1,n+1))
        def dlm_n(n):
            # Real DLM fixture: change the board number and its XOR checksum.
            chars="kigmklemgefppblonmfdgiimeb"
            checksum=15^1
            header=f"[Document]\nFrom board=1\nTo board={n}\nCrypto key=0\n"
            return (header+"".join(f"Duplicates {i:02}=0\nBoard {i:02}={chars}{checksum^i:03}\n" for i in range(1,n+1))).encode()
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            config={"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","compsOnly":False,"minBoards":16}
            (inbox.parent/"config.json").write_text(json.dumps(config))
            # The first short version of a file cannot cause a valid alternate attachment to be discarded.
            score_only=b'[Board "16"]\n[Deal ""]\n[ScoreTable "PairId_NS;PairId_EW;Score_NS"]\n1 2 420\n'
            files=[("RDF20261209#1.dup",dup()*16),("FCS16.pbn",pbn_n(16)),
                   ("SHORT15.dup",dup()*15),("SHORTPBN.pbn",pbn_n(15)+score_only),
                   ("SHORTDLM.dlm",dlm_n(15)),("DLM16.dlm",dlm_n(16)),
                   ("SAME.dup",dup()*15),("SAME.pbn",pbn_n(16)),
                   ("ONE.dup",dup()),("BAD.dup",b"bad")]
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":name,"data":base64.b64encode(raw).decode()} for name,raw in files]}))
            with patch("process_inbox.enrich",wraps=enrich) as calculated:
                process(root)
                self.assertEqual(calculated.call_count,4,"Only eligible real distributions reach DDS")
            records=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual([records[f"a:{i}"]["status"] for i in range(len(files))],
                             ["published","published","filtered","filtered","filtered","published","filtered","published","filtered","failed"])
            for i,count in ((2,15),(3,15),(4,15),(6,15),(8,1)):
                row=records[f"a:{i}"]
                self.assertEqual((row["reason"],row["boardCount"],row["minimumBoards"]),("too-few-boards",count,16))
                self.assertNotIn("notification",row)
            self.assertEqual(len(list(root.glob("donnes*.pbn"))),4)
            self.assertEqual(records["a:0"]["notification"]["count"],16)
            self.assertEqual(records["a:1"]["notification"]["count"],16)
            club=json.loads((root/(records["a:0"]["base"]+".json")).read_text())
            comp=json.loads((root/(records["a:1"]["base"]+".json")).read_text())
            self.assertNotIn("competition",club)
            self.assertEqual(club["date"],"2026-12-09")
            self.assertEqual(len([k for k in club if k.isdigit()]),16)
            self.assertTrue(all("noteNs" in club[str(n)] and "noteN" not in club[str(n)] for n in range(1,17)))
            self.assertIs(comp["competition"],True)
            self.assertTrue(all("noteN" in comp[str(n)] for n in range(1,17)))
            process(root)
            self.assertEqual(len(list(root.glob("donnes*.pbn"))),4)
        self.assertEqual(minimum_boards({}),16)
        for bad in (0,-1,41,True,"16",16.5,None):
            with self.assertRaises(ValueError):minimum_boards({"minBoards":bad})
    def test_window(self):
        entries=[dict(name=n,key=str(i),received=t) for i,(n,t) in enumerate([
            ("FCSMP2S1.DUP",0),("fcsmp2s1.pbn",9*60000),("FCSMP2S1.dup",11*60000),("FCSMP2S2.dup",9*60000)])]
        self.assertEqual([len(g) for g in group_entries(entries)],[2,1,1])
    def test_real_dds_and_publication(self):
        pbn=enrich(read_pbn(PBN))
        self.assertIn('[ParContract "',pbn)
        self.assertIn('N S 13',pbn)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            config=inbox.parent/"config.json"
            config.write_text(json.dumps({"enabled":False,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            first=1767225600000
            for key,received,name,data in [
                ("a",first,"FCSMP2S1.dup",b"bad"),("b",first+1000,"FCSMP2S1.pbn",PBN),
                ("c",first+600000,"FCSMP2S1.dup",dup()),("d",first+600001,"FCSMP2S1.pbn",PBN)]:
                (inbox/(key+".json")).write_text(json.dumps({"received":received,"files":[{"name":name,"data":base64.b64encode(data).decode()}]}))
            process(root);self.assertEqual(list(root.glob("*.pbn")),[])
            config.write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","minBoards":1}))
            process(root)
            self.assertEqual(len(list(root.glob("*.pbn"))),2)
            self.assertTrue((root/"donnes-nom-FCSMP2S1.json").exists())
            self.assertIn("1",json.loads((root/"donnes-nom-FCSMP2S1.json").read_text()))
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual([state[k+":0"]["status"] for k in "abcd"],["duplicate","published","duplicate","published"])
            self.assertEqual(state["b:0"]["notification"],{"kind":"published","name":"FCSMP2S1.pbn","count":1,"date":""})
            self.assertNotIn("notification",state["a:0"])
            process(root);self.assertEqual(len(list(root.glob("*.pbn"))),2)
if __name__=="__main__":unittest.main()

