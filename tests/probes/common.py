"""Shared settings for the probes: where Kiwi runs and where screenshots go."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
# A Kiwi dev server with this plugin built and copied into static/plugins/.
KIWI_URL = os.environ.get('KIWI_URL', 'http://localhost:8080/')
SHOTS = os.path.join(os.environ.get('SHOTS_DIR', os.path.join(HERE, 'shots')), '')
os.makedirs(SHOTS, exist_ok=True)
