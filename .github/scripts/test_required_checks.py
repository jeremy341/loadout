import json
import unittest
from pathlib import Path

from check_required_checks import ROOT, render_table, validate_contract


def load_contract():
    return json.loads((ROOT / ".github" / "required-checks.json").read_text(encoding="utf-8"))


def workflow_source(
    browser_name="Landing browser",
    browser_needs="[repository-integrity, browser-shard]",
    browser_if="    if: always()\n",
    quality_if="",
):
    return f"""name: Repository integrity
jobs:
  repository-integrity:
    name: Repository integrity
  landing-quality:
    name: Landing quality
{quality_if}  landing-browser:
    name: {browser_name}
    needs: {browser_needs}
{browser_if}  browser-shard:
    name: Browser ${{{{ matrix.name }}}}
"""


def docs_source(contract):
    return f"""# Required CI checks

<!-- required-checks:start -->
{render_table(contract)}
<!-- required-checks:end -->
"""


class RequiredChecksTests(unittest.TestCase):
    def test_current_contract_matches_workflow_and_docs(self):
        contract = load_contract()
        errors = validate_contract(contract, workflow_source(), docs_source(contract))
        self.assertEqual(errors, [])

    def test_detects_ci_job_name_drift(self):
        contract = load_contract()
        errors = validate_contract(contract, workflow_source(browser_name="Browser results"), docs_source(contract))
        self.assertIn("Job 'landing-browser' must keep the display name 'Landing browser'.", errors)

    def test_detects_missing_browser_aggregator_dependency(self):
        contract = load_contract()
        errors = validate_contract(contract, workflow_source(browser_needs="landing-quality"), docs_source(contract))
        self.assertIn("The 'landing-browser' job must aggregate 'browser-shard'.", errors)

    def test_detects_drift_in_generated_docs(self):
        contract = load_contract()
        docs = docs_source(contract).replace("Landing quality", "Landing quality (renamed)")
        errors = validate_contract(contract, workflow_source(), docs)
        self.assertIn("The required-check table does not match .github/required-checks.json.", errors)

    def test_rejects_unknown_and_repeated_lane_entries(self):
        contract = load_contract()
        contract["lanes"][0]["checks"].extend(["missing-check", "landing-quality"])
        errors = validate_contract(contract, workflow_source(), docs_source(contract))
        self.assertIn("Lane 'main' references unknown check 'missing-check'.", errors)
        self.assertIn("Lane 'main' lists 'landing-quality' more than once.", errors)

    def test_rejects_a_lane_with_no_required_checks(self):
        contract = load_contract()
        contract["lanes"][0]["checks"] = []
        errors = validate_contract(contract, workflow_source(), docs_source(contract))
        self.assertIn("Lane 'main' must require at least one status check.", errors)

    def test_detects_a_missing_always_condition_on_the_browser_aggregator(self):
        contract = load_contract()
        expected = "The 'landing-browser' job must keep 'if: always()'."
        errors = validate_contract(contract, workflow_source(browser_if=""), docs_source(contract))
        self.assertIn(expected, errors)
        errors = validate_contract(contract, workflow_source(browser_if="    if: success()\n"), docs_source(contract))
        self.assertIn(expected, errors)

    def test_accepts_an_expression_wrapped_always_condition(self):
        contract = load_contract()
        workflow = workflow_source(browser_if="    if: ${{ always() }}\n")
        self.assertEqual(validate_contract(contract, workflow, docs_source(contract)), [])

    def test_detects_a_job_level_condition_on_a_required_job(self):
        contract = load_contract()
        workflow = workflow_source(quality_if="    if: github.event_name == 'pull_request'\n")
        errors = validate_contract(contract, workflow, docs_source(contract))
        self.assertIn("Required job 'landing-quality' must not have a job-level 'if:'.", errors)

    def test_ignores_step_level_conditions(self):
        contract = load_contract()
        workflow = workflow_source(quality_if="    steps:\n      - name: Lint\n        if: always()\n")
        self.assertEqual(validate_contract(contract, workflow, docs_source(contract)), [])

    def test_requires_a_main_lane(self):
        contract = load_contract()
        contract["lanes"][0]["branch"] = "release"
        errors = validate_contract(contract, workflow_source(), docs_source(contract))
        self.assertIn("The required-check JSON must define a 'main' lane.", errors)

    def test_requires_the_main_lane_to_have_checks(self):
        contract = load_contract()
        contract["lanes"][0]["checks"] = []
        errors = validate_contract(contract, workflow_source(), docs_source(contract))
        self.assertIn("The 'main' lane must require at least one status check.", errors)


if __name__ == "__main__":
    unittest.main()
