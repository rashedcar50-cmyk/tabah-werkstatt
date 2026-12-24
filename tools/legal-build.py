#!/usr/bin/env python3
# Builds rechtliches.html from legal/*.md (templates from the legal review of 23.12.2026). Run after changing a text:
#   python3 tools/legal-build.py
import html, os, markdown
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
docs = [('avv', 'Vereinbarung zur Auftragsverarbeitung (AVV)'), ('beschaeftigte', 'Information für Beschäftigte'), ('mikrofon', 'Hinweis zum Mikrofon'), ('dsfa', 'Datenschutz-Folgenabschätzung (DSFA)')]
texts = {k: open(os.path.join(root, 'legal', k + '.md'), encoding='utf-8').read() for k, _ in docs}
blank = '[bitte ergänzen'
md = lambda t: markdown.markdown(t, extensions=['tables', 'sane_lists', 'nl2br']).replace('[bitte ergänzen]', '<mark>[bitte ergänzen]</mark>')
body = ''.join('<section id="%s"><p class="noprint"><button type="button" onclick="printOne(\'%s\')">Drucken / als PDF speichern</button> <a href="#top">nach oben</a></p>%s</section>' % (k, k, md(texts[k])) for k, _ in docs)
nav = ''.join('<li><a href="#%s">%s</a> (%d Stellen auszufüllen)</li>' % (k, html.escape(n), texts[k].count(blank)) for k, n in docs)
page = open(os.path.join(root, 'legal', 'page.html'), encoding='utf-8').read().replace('<!--NAV-->', nav).replace('<!--BODY-->', body)
open(os.path.join(root, 'rechtliches.html'), 'w', encoding='utf-8').write(page)
print({k: texts[k].count(blank) for k, _ in docs})
