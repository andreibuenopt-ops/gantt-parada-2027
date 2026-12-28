"""Junta a página e os dados em Gantt_Parada_2027.html, que abre com dois cliques."""
from pathlib import Path

pasta = Path(__file__).parent
ler = lambda nome: (pasta / nome).read_text(encoding="utf-8")
html = ler("index.html")
dados = "".join(
    f'<script type="application/json" id="dados-{n}">{ler(n + ".json").replace("<", chr(92) + "u003c")}</script>\n'
    for n in ("tarefas", "base")
)
html = html.replace('<script src="motor.js"></script>', dados + "<script>\n" + ler("motor.js") + "</script>")
html = html.replace('<script src="banco.js"></script>', "<script>\n" + ler("banco.js") + "</script>")
html = html.replace('<script src="semana.js"></script>', "<script>\n" + ler("semana.js") + "</script>")
html = html.replace('<script src="app.js"></script>', "<script>\n" + ler("app.js") + "</script>")
(pasta / "Gantt_Parada_2027.html").write_text(html, encoding="utf-8")
