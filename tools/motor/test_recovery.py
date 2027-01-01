from copy import deepcopy
import unittest

from learning import RECOVERY, RESCUE, start, finish, predict, optimize, references, CMU
from recovery import RISE, profile, preserves
from test_trainer import request, results


def example():
    data = request()
    policy = data["policy"]
    policy["contract"] = RECOVERY
    policy["weights"] = policy["weights"][:RECOVERY["count"]]
    row = data["episodes"][0]
    row["returnTick"] = 440
    m = row["samples"][0]
    m["role"] = "knee"
    x = m["x"]
    x[52], x[53], x[43], x[44] = 0, 1, 0, 1
    x[25], x[33], x[42], x[35] = 1, .4, .84, .05
    m.update(predict(policy["weights"], m))
    data["rise"] = deepcopy(RISE)
    return data


class Recovery(unittest.TestCase):
    def test_feedback_changes_weights_and_contact_veto_wins(self):
        a = example()
        b = deepcopy(a)
        b["reviews"][0]["vote"] = "A"
        plan = start(a)
        self.assertNotEqual(plan["options"][1], start(b)["options"][1])
        self.assertTrue(all(len(p["x"]) == 58 for probes in plan["probes"] for p in probes))
        self.assertEqual(finish(a, plan, results(a))["best"], 2)

    def test_motion_influences_the_update_and_only_pinned_takes_are_admitted(self):
        a = example()
        a["reviews"] = []
        p = a["policy"]
        trained = start(a)
        self.assertEqual(trained["profiles"]["rise"], profile(RISE))
        # Same observation and optimization seed with leg flexion removed.
        ablated = deepcopy(RISE)
        for clip in ablated["clips"]:
            for frame in clip["frames"]:
                frame[1] *= .2
        weak = profile(RISE)
        for pose in weak.values():
            for point in pose["extension"]:
                point[1] *= .2
        y = optimize(p["weights"], a["episodes"], [], dict(references(CMU), rise=weak), a["seed"])[0]
        z = optimize(p["weights"], a["episodes"], [], dict(references(CMU), rise=profile(RISE)), a["seed"])[0]
        self.assertNotEqual(y, z)
        for foreign in [ablated, dict(RISE, clips=[{"id": "140_02"}])]:
            with self.assertRaises(ValueError):
                start(dict(a, rise=foreign))

    def test_equal_batch_totals_cannot_hide_a_new_individual_failure(self):
        success = example()["episodes"][0]
        fail = dict(success, strict=False, returnTick=None, post=0, **{"pass": False})
        self.assertFalse(preserves([success, fail], [fail, success]))
        self.assertTrue(preserves([success, fail], [success, success]))

    def test_rescue_preserves_schema_and_its_authorized_vote_influences_actions(self):
        a = example()
        a["policy"]["contract"] = RESCUE
        b = deepcopy(a)
        b["reviews"][0]["vote"] = "reject"
        plan = start(a)
        self.assertNotEqual(plan["options"][1], start(b)["options"][1])
        self.assertTrue(all(p["contract"] == RESCUE for p in plan["options"]))
        self.assertEqual(finish(a, plan, results(a))["best"], 2)

    def test_rejects_stride_and_fall_observations(self):
        a = example()
        with self.assertRaises(ValueError):
            predict(a["policy"]["weights"], {"x": [0.]*5})
        m = a["episodes"][0]["samples"][0]
        m["x"][53] = 0
        with self.assertRaises(ValueError):
            start(a)
