"""Regression tests for built-in artwork with the local image analyzer."""
import base64
import unittest
from unittest.mock import patch
from pathlib import Path

import colab_server as server


class SceneAnalysisTest(unittest.TestCase):
    @patch.object(server, "USE_QWEN_VL", False)
    @patch.object(server, "ENABLE_BLIP", False)
    def test_builtin_art_keeps_genre(self):
        for scene, genre in [
            ("xianxia_peaks", "东方仙侠"),
            ("cyber_rain", "赛博科幻"),
            ("dark_citadel", "暗黑奇幻 RPG"),
        ]:
            with self.subTest(scene=scene):
                assets = Path(server.ROOT_DIR) / "src/assets/images"
                art = next(assets.glob(f"concept_{scene}_*.jpg"))
                payload = server.AnalyzeImagePayload(
                    imageBase64=base64.b64encode(art.read_bytes()).decode(),
                    templateGenre=genre,
                )
                result = server.analyze_image(payload)
                self.assertEqual(result["analysis"]["genre"], genre)
