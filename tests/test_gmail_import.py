import base64, json, pathlib, tempfile, unittest, sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"automation"))
from convert_deals import read_dup,read_pbn,valid_deal,enrich
from process_inbox import group_entries,process,has_session_date
DEAL="N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"
PBN=('[Board "1"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "'+DEAL+'"]\n').encode()
def dup():
    return b"".join(f"{n:02}".encode() for n in range(1,40))+b" "*68+b" "*10
class Test(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(read_pbn(PBN),read_dup(dup()))
        with self.assertRaises(ValueError):read_dup(dup()[:-1])
        with self.assertRaises(ValueError):valid_deal(DEAL.replace("AKQJT98765432...","AKQJT9876543A..."))
    def test_40_boards(self):
        boards=read_dup(dup()*40)
        self.assertEqual([b.number for b in boards],list(range(1,41)))
        pbn=enrich(boards)
        self.assertEqual(read_pbn(pbn.encode()),boards)
        with self.assertRaises(ValueError):read_dup(dup()*41)
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z"}))
            (inbox/"a.json").write_text(json.dumps({"received":1767225600000,"files":[{"name":"TEST40.dup","data":base64.b64encode(dup()*40).decode()}]}))
            process(root)
            data=json.loads((root/"donnes-nom-TEST40.json").read_text())
            self.assertEqual(set(data),{str(n) for n in range(1,41)})
            self.assertEqual(read_pbn((root/"donnes-nom-TEST40.pbn").read_bytes()),boards)
    def test_failure_notification(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            inbox=root/"gmail-import/inbox";inbox.mkdir(parents=True)
            (inbox.parent/"config.json").write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z"}))
            first=1767225600000
            for key,received in [("a",first),("b",first+1000)]:
                (inbox/(key+".json")).write_text(json.dumps({"received":received,"files":[{"name":"FAIL.dup","data":base64.b64encode(b"invalid").decode()}]}))
            process(root)
            state=json.loads((inbox.parent/"state.json").read_text())["entries"]
            self.assertEqual(state["a:0"]["notification"],{"kind":"failed","name":"FAIL.dup","notBefore":first+600000})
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
            settings={"enabled":True,"activatedAt":"2026-01-01T00:00:00Z","compsOnly":True}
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
            config.write_text(json.dumps({"enabled":False,"activatedAt":"2026-01-01T00:00:00Z"}))
            first=1767225600000
            for key,received,name,data in [
                ("a",first,"FCSMP2S1.dup",b"bad"),("b",first+1000,"FCSMP2S1.pbn",PBN),
                ("c",first+600000,"FCSMP2S1.dup",dup()),("d",first+600001,"FCSMP2S1.pbn",PBN)]:
                (inbox/(key+".json")).write_text(json.dumps({"received":received,"files":[{"name":name,"data":base64.b64encode(data).decode()}]}))
            process(root);self.assertEqual(list(root.glob("*.pbn")),[])
            config.write_text(json.dumps({"enabled":True,"activatedAt":"2026-01-01T00:00:00Z"}))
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
