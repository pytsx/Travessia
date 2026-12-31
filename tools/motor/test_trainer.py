import json
import tempfile
import threading
import unittest
from copy import deepcopy
from http.client import HTTPConnection
from pathlib import Path

from trainer import server, Trainer
from learning import CMU, SEED, N, start, finish, predict, references


def request():
    p = deepcopy(SEED)
    p["weights"][480] = .2
    x = [0.] * N
    x[35], x[43], x[52] = .7, 1, 1
    m = dict(role="hip", x=x, base=0., min=-.3, max=.4)
    m.update(predict(p["weights"], m))
    c = dict(split="train", seed=100004, kind="slope")
    row = dict(**c, mm=1., fullMm=3., head=0., slip=.4, spin=2., assistance=1., post=240,
               effort=255., requested=1, impacts=1, finite=True, fallback=False, strict=True,
               features=[.3]*6, samples=[m])
    row["pass"] = True
    feedback = dict(**c, authorized=True, vote="B", id="sample", features=dict(A=[.1]*6, B=[.8]*6),
                    to=20, examples=[dict(t=16, x=x, action=m["action"], reference=0)])
    feedback["from"] = 10
    return dict(policy=p, scenarios=[c], episodes=[row], references=CMU, reviews=[feedback],
                seed=91, objective="control", parent="test")


def results(data):
    row = {k: v for k, v in data["episodes"][0].items() if k != "samples"}
    return [[row], [dict(row, strict=False, fullMm=4.001, slip=0.)], [dict(row, slip=.2)]]


class LocalTraining(unittest.TestCase):
    def test_vote_acts_before_physical_selection(self):
        a = request()
        b = deepcopy(a)
        b["reviews"][0]["vote"] = "A"
        self.assertNotEqual(start(a)["options"][1], start(b)["options"][1])
        self.assertEqual(start(a), start(a))
        result = finish(a, start(a), results(a))
        self.assertEqual(result["best"], 2)
        self.assertGreater(result["scores"][2], result["scores"][0])
        self.assertGreater(references(CMU)["land"]["knee"], 0)

    def test_reject_foreign_reference_unapproved_review_holdout_and_wrong_action(self):
        for mutate in [lambda p: p.update(references="other"),
                       lambda p: p["reviews"][0].update(authorized=False),
                       lambda p: p["reviews"][0].update(seed=300000),
                       lambda p: p["episodes"][0]["samples"][0].update(target=.08),
                       lambda p: p["scenarios"][0].update(split="validation"),
                       lambda p: p["policy"]["weights"].__setitem__(0, float("nan"))]:
            payload = request()
            mutate(payload)
            with self.assertRaises(ValueError):
                start(payload)

    def test_immutable_receipt_and_reopen(self):
        with tempfile.TemporaryDirectory() as d:
            t = Trainer(Path(d))
            data = request()
            ask = t.submit("/motor/start", data)
            answer = dict(ticket=ask["ticket"], results=results(data))
            chosen = t.submit("/motor/finish", answer)
            with self.assertRaises(ValueError):
                t.submit("/motor/finish", answer)
            versions = Trainer(Path(d)).submit("/motor/history", {})["versions"]
            self.assertEqual(versions[0]["policy"], chosen["policy"])
            saved = json.loads(next(Path(d).glob("*.json")).read_text(encoding="utf8"))
            self.assertEqual(saved["request"], data)

    def test_loopback_has_no_directory_listing_or_cross_origin_requests(self):
        with tempfile.TemporaryDirectory() as d:
            html = Path(d) / "studio.html"
            html.write_text("<head></head>")
            with server(html, Path(d)) as http:
                worker = threading.Thread(target=http.serve_forever, daemon=True)
                worker.start()
                try:
                    def send(path, method="GET", **headers):
                        con = HTTPConnection(http.host, timeout=3)
                        con.request(method, path, body="{}", headers=headers)
                        r = con.getresponse()
                        body = r.read()
                        con.close()
                        return r.status, body
                    self.assertIn(http.token.encode(), send("/")[1])
                    self.assertEqual(send("/studio.html")[0], 404)
                    self.assertEqual(send("/", Host="foreign")[0], 404)
                    auth = {"X-Travessia": http.token, "Content-Type": "application/json"}
                    self.assertEqual(send("/motor/history", "POST", Origin="null", **auth)[0], 403)
                    self.assertEqual(send("/motor/history", "POST", Origin=http.url, **auth)[0], 200)
                finally:
                    http.shutdown()
                    worker.join()


if __name__ == "__main__":
    unittest.main()
