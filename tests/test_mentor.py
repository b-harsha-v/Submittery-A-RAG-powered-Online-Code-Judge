import unittest
from unittest.mock import patch, Mock
from backend.common import generate, MentorError
import requests

class MentorTests(unittest.TestCase):
    @patch.dict("os.environ", {"GEMINI_API_KEY": "test"})
    @patch("backend.common.requests.post")
    def test_transient_fallback(self, post):
        good = Mock(status_code=200)
        good.json.return_value = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "Good"}, {"text": " answer"}]}}]}
        for failure in (Mock(status_code=503), requests.Timeout()):
            post.reset_mock()
            post.side_effect = [failure, good]
            self.assertEqual(generate("sample"), "Good answer")
            self.assertEqual(post.call_count, 2)
            self.assertNotEqual(post.call_args_list[0].args[0], post.call_args_list[1].args[0])

    @patch.dict("os.environ", {"GEMINI_API_KEY": "test"})
    @patch("backend.common.requests.post")
    def test_permission_error(self, post):
        post.return_value.status_code = 403
        with self.assertRaisesRegex(MentorError,"denied access"):
            generate("sample",explain_errors=True)
        post.assert_called_once()
