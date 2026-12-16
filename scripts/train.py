"""Build the Pathways task-language model from O*NET 30.0 text files.
Pass the directory containing Occupation Data.txt, Interests.txt, Task Statements.txt.
"""
from collections import Counter, defaultdict
from pathlib import Path
import csv, json, math, re, sys

source = Path(sys.argv[1])
def rows(name):
    with (source / (name + '.txt')).open(encoding='utf-8-sig') as f:
        yield from csv.DictReader(f, delimiter='\t')

jobs = {r['Title']:r for r in rows('Occupation Data')}
interest = defaultdict(dict)
for row in rows('Interests'):
    if row['Scale ID']=='OI':
        interest[row['O*NET-SOC Code']][row['Element Name'][0]] = float(row['Data Value'])
tasks = defaultdict(list)
for row in rows('Task Statements'):
    tasks[row['O*NET-SOC Code']].append(row['Task'])

model = {}
counts = {}
frequency = Counter()
for line in Path('server/routes.txt').read_text().splitlines():
    if line.startswith('#'):
        sector = line[1:]
        continue
    key, title, job, course, skills, project, role = line.split('|')
    record = jobs[job]
    code = record['O*NET-SOC Code']
    profile = [interest[code][k] for k in 'RIASEC']
    model[key] = dict(code=code, profile=profile)
    corpus = ' '.join(tasks[code] + [record['Description']] + [title, skills, job, project, course, role]*4)
    words = re.findall('[a-z]{3,}',corpus.lower())
    counts[key] = Counter(w[:-1] if len(w)>4 and w.endswith('s') and not w.endswith('ss') else w for w in words)
    frequency.update(set(words))

# Smoothed multinomial naive Bayes log likelihood ratios vs the pooled vocabulary.
vocab = {word for word,n in frequency.items() if n <= len(model)*0.5}
pool = sum(counts.values(),Counter())
total = sum(pool[w] for w in vocab)
for key, bag in counts.items():
    size = sum(bag[w] for w in vocab)
    weights = {}
    for word in sorted(bag.keys() & vocab):
        prior = pool[word] / total
        weights[word] = round(math.log(1 + bag[word]/(size*prior)),3)
    model[key]['terms'] = weights
Path('server/model.json').write_text(json.dumps(model,separators=(',',':')))
