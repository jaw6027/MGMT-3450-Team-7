"""Refresh the editable prototype inside its already-exported standalone shell."""
from html import escape, unescape
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
source_path = root / 'prototype.fragment.html'
original_source = source_path.read_text(encoding='utf-8').strip()
shared = root.parents[1] / 'shared' / 'field-help'
guide = (shared / 'field-guide.js').read_text(encoding='utf-8').replace('export function fieldGuide', 'function fieldGuide')
behavior = (shared / 'field-help.js').read_text(encoding='utf-8').replace("import {fieldGuide} from './field-guide.js';", '').replace('export function installFieldHelp', 'function installFieldHelp')
styles = (shared / 'field-help.css').read_text(encoding='utf-8')
help_start, help_end = '<!--__FIELD_HELP_START__-->', '<!--__FIELD_HELP_END__-->'
if original_source.count(help_start) != 1 or original_source.count(help_end) != 1:
    raise SystemExit('Expected exactly one shared field-help section; refusing an ambiguous replacement.')
help_bundle = help_start + '\n<style>\n' + styles + '\n</style>\n<script>\n(()=>{\n' + guide + '\n' + behavior + "\ninstallFieldHelp({app:'prototype',root:document.getElementById('cstc-customer-preview')});\n})();\n</script>\n" + help_end
source = original_source[:original_source.index(help_start)] + help_bundle + original_source[original_source.index(help_end) + len(help_end):]
page = root / 'index.html'
document = page.read_text(encoding='utf-8')
match = re.search(r'(<iframe\b[^>]*\bdata-srcdoc=")([^"]*)(")', document)
if not match:
    raise SystemExit('Standalone preview iframe not found; refusing to change the export.')
frame = unescape(match[2])
start, end = '<!--__CSTC_FRAGMENT_START__-->', '<!--__CSTC_FRAGMENT_END__-->'
if source.count(start) != 1 or source.count(end) != 1 or frame.count(start) != 1 or frame.count(end) != 1:
    raise SystemExit('Expected exactly one source fragment; refusing an ambiguous replacement.')
old_start, old_end = frame.index(start), frame.index(end) + len(end)
updated = frame[:old_start] + source + frame[old_end:]
rendered = document[:match.start(2)] + escape(updated, quote=True) + document[match.end(2):]
if '--check' in sys.argv:
    if source != original_source or rendered != document:
        raise SystemExit('Export is out of date. Run python3 scripts/build.py.')
    print('Standalone export matches the editable prototype.')
else:
    source_path.write_text(source + '\n', encoding='utf-8')
    page.write_text(rendered, encoding='utf-8')
    print('Updated index.html from prototype.fragment.html.')
