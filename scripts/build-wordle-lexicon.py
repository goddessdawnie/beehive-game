#!/usr/bin/env python3
"""Read pinned ESDB checkout with built scowl.db. No answer lists or web calls."""
import json, re, sqlite3, subprocess, sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
pin = '7e99edab8e32f9f9ea2b15f249ca8d4d67237410'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==pin
db = sqlite3.connect(root / 'scowl.db')
def words(size):
    raw = subprocess.check_output([str(root/'scowl'),'--db',str(root/'scowl.db'),'word-list',str(size),'A','1','--wo-poses=abbr','--nosuggest'],cwd=root,text=True)
    return {w for w in raw.splitlines() if re.fullmatch('[a-z]{5}',w)}
tiers = [words(n) for n in (35,50,60)]
# Exclude ordinary plural-only / regular third-person-S forms. Retain words
# with a separate qualifying lexical sense (CORPS, CLASS, BASIS, ABYSS).
forms = {}
for w,p in db.execute("SELECT DISTINCT word,pos FROM scowl_ WHERE size<=60 AND spelling IN ('_','A') AND variant_level<=1 AND length(word)=5 AND word=lower(word)"):
    forms.setdefault(w,set()).add(p)
eligible = {w for w in tiers[-1] if not (w.endswith('s') and forms.get(w) and forms[w] <= {'ns','nss','ms','vs'})}
ordered = sorted(eligible,key=lambda w:(next(i for i,t in enumerate(tiers) if w in t),w))
assert {'corps','class','abyss','basis','glass'} <= set(ordered)
assert not {'cores','buses','dogs','cats'} & set(ordered)
out = '// Copyright 2000-2026 by Kevin Atkinson (SCOWLv2).\n'
out += '// Generated from ESDB rel-2026.02.25; see assets/licenses/wordle-esdb-Copyright.txt.\n'
out += '// Independent candidate dictionary; sorted by SCOWL commonness tier then alphabetically.\n'
out += 'export const wordleLexicon=Object.freeze('+json.dumps([w.upper() for w in ordered],separators=(',',':'))+');\n'
Path('js/wordle-lexicon.js').write_text(out)
print(len(ordered), 'unique candidates')
