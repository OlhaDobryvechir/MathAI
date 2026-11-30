"""Flask-сервер, що віддає статичний фронтенд."""
from pathlib import Path

from flask import Flask, redirect, send_from_directory

STATIC_DIR = Path(__file__).parent / "static"

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="/static")


@app.route("/")
def index():
    return send_from_directory(STATIC_DIR, "index.html")


@app.route("/chart")
def chart_no_slash():
    return redirect("/chart/")


@app.route("/chart/")
def chart():
    return send_from_directory(STATIC_DIR / "chart", "index.html")


@app.route("/chart/<path:filename>")
def chart_files(filename):
    return send_from_directory(STATIC_DIR / "chart", filename)


if __name__ == "__main__":
    app.run(debug=True)
