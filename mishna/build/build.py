"""Builds mishna/data from the text of the Mishnah and the summaries.

The text is the Vilna 1913 edition (public domain), downloaded from Sefaria once and kept in build/cache/.
The summaries are written by hand in build/summaries/<id>.txt, one line per mishna:  "<chapter>:<mishna> <summary>".
Run:  python3 mishna/build/build.py
"""
import json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, 'cache')
DATA = os.path.join(ROOT, 'data')
VERSION = 'Mishnah, ed. Romm, Vilna 1913'

SEDARIM = [
  ('zeraim', 'זרעים', ['Berakhot ברכות', 'Peah פאה', 'Demai דמאי', 'Kilayim כלאים', 'Sheviit שביעית', 'Terumot תרומות',
                       'Maasrot מעשרות', 'Maaser_Sheni מעשר_שני', 'Challah חלה', 'Orlah ערלה', 'Bikkurim ביכורים']),
  ('moed', 'מועד', ['Shabbat שבת', 'Eruvin עירובין', 'Pesachim פסחים', 'Shekalim שקלים', 'Yoma יומא', 'Sukkah סוכה',
                    'Beitzah ביצה', 'Rosh_Hashanah ראש_השנה', "Ta'anit תענית", 'Megillah מגילה', 'Moed_Katan מועד_קטן', 'Chagigah חגיגה']),
  ('nashim', 'נשים', ['Yevamot יבמות', 'Ketubot כתובות', 'Nedarim נדרים', 'Nazir נזיר', 'Sotah סוטה', 'Gittin גיטין', 'Kiddushin קידושין']),
  ('nezikin', 'נזיקין', ['Bava_Kamma בבא_קמא', 'Bava_Metzia בבא_מציעא', 'Bava_Batra בבא_בתרא', 'Sanhedrin סנהדרין', 'Makkot מכות',
                         'Shevuot שבועות', 'Eduyot עדיות', 'Avodah_Zarah עבודה_זרה', 'Avot אבות', 'Horayot הוריות']),
  ('kodashim', 'קדשים', ['Zevachim זבחים', 'Menachot מנחות', 'Chullin חולין', 'Bekhorot בכורות', 'Arakhin ערכין', 'Temurah תמורה',
                         'Keritot כריתות', 'Meilah מעילה', 'Tamid תמיד', 'Middot מדות', 'Kinnim קינים']),
  ('tahorot', 'טהרות', ['Kelim כלים', 'Oholot אהלות', 'Negaim נגעים', 'Parah פרה', 'Tahorot טהרות', 'Mikvaot מקואות', 'Niddah נדה',
                        'Makhshirin מכשירין', 'Zavim זבים', 'Tevul_Yom טבול_יום', 'Yadayim ידים', 'Oktzin עוקצין']),
]

def slug(en): return en.lower().replace("'", '').replace('_', '-')

def fetch(en):
  os.makedirs(CACHE, exist_ok=True)
  fn = os.path.join(CACHE, slug(en) + '.json')
  if not os.path.exists(fn):
    title = 'Pirkei_Avot' if en == 'Avot' else 'Mishnah_' + en
    url = 'https://www.sefaria.org/api/v3/texts/' + urllib.parse.quote(title) + '?version=hebrew|' + urllib.parse.quote(VERSION)
    for i in range(4):
      try:
        data = json.loads(urllib.request.urlopen(url, timeout=60).read()); break
      except Exception as e:
        print('retry', en, e); time.sleep(3)
    v = data['versions'][0]
    assert v['versionTitle'] == VERSION, v['versionTitle']
    json.dump(v['text'], open(fn, 'w'), ensure_ascii=False)
  return json.load(open(fn))

def clean(s):
  s = re.sub(r'<br\s*/?>', ' ', s)
  s = re.sub(r'<[^>]+>', '', s)
  return re.sub(r'\s+', ' ', s).strip()

def words(s): return len(s.split())

def summaries(tid, chapters):
  fn = os.path.join(HERE, 'summaries', tid + '.txt')
  out = [[''] * len(c) for c in chapters]
  if not os.path.exists(fn): return out, 0
  n = 0
  for line in open(fn, encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#'): continue
    m = re.match(r'(\d+):(\d+)\s+(.+)', line)
    if not m: sys.exit(f'{fn}: bad line: {line}')
    c, i, text = int(m[1]), int(m[2]), m[3].strip()
    if c > len(out) or i > len(out[c - 1]): sys.exit(f'{fn}: no mishna {c}:{i}')
    if out[c - 1][i - 1]: sys.exit(f'{fn}: {c}:{i} twice')
    out[c - 1][i - 1] = text; n += 1
  return out, n

def main():
  os.makedirs(os.path.join(DATA, 'text'), exist_ok=True)
  os.makedirs(os.path.join(DATA, 'sum'), exist_ok=True)
  index, total, done = [], 0, 0
  for sid, she, tractates in SEDARIM:
    seder = {'id': sid, 'he': she, 'tractates': []}
    for t in tractates:
      en, he = t.split(' ')
      tid = slug(en)
      chapters = [[clean(m) for m in c] for c in fetch(en)]
      json.dump(chapters, open(os.path.join(DATA, 'text', tid + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
      sums, n = summaries(tid, chapters)
      json.dump(sums, open(os.path.join(DATA, 'sum', tid + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
      seder['tractates'].append({'id': tid, 'he': he.replace('_', ' '), 'words': [[words(m) for m in c] for c in chapters], 'letters': [[len(m.replace(' ', '')) for m in c] for c in chapters], 'sumWords': [[words(m) for m in c] for c in sums], 'sumLetters': [[len(m.replace(' ', '')) for m in c] for c in sums], 'summarized': n})
      total += sum(len(c) for c in chapters); done += n
    index.append(seder)
  json.dump(index, open(os.path.join(DATA, 'index.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
  print(f'{total} mishnayot, {done} with a summary')

if __name__ == '__main__':
  main()
