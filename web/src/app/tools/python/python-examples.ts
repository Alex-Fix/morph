export interface Example { id: string; title: string; code: string; stdin?: string }

/** Short programs for the examples menu. The titles are English texts the page translates; the code stays as it is. */
export const EXAMPLES: readonly Example[] = [
  {
    id: 'hello',
    title: 'Hello, world',
    code: `name = "Morph"
print(f"Hello, {name}!")
print("Python runs here, in your browser tab.")
`,
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci numbers',
    code: `def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b

print(list(fibonacci(15)))
print("The 200th number has", len(str(next(x for i, x in enumerate(fibonacci(300)) if i == 200))), "digits")
`,
  },
  {
    id: 'statistics',
    title: 'Math and statistics',
    code: `import math
import statistics

data = [2, 4, 4, 4, 5, 5, 7, 9]
print("mean", statistics.mean(data))
print("median", statistics.median(data))
print("stdev", round(statistics.pstdev(data), 3))
print("sqrt(2)", math.sqrt(2))
print("gcd(84, 36)", math.gcd(84, 36))
math.factorial(20)
`,
  },
  {
    id: 'strings',
    title: 'String tools',
    code: `text = "The quick brown fox jumps over the lazy dog"
words = text.split()
print(len(words), "words")
print(" ".join(w.capitalize() for w in words))
print(text[::-1])
print(sorted(set(text.lower().replace(" ", ""))))
print("palindrome:", (s := "level") == s[::-1])
`,
  },
  {
    id: 'datetime',
    title: 'Dates and times',
    code: `from datetime import date, datetime, timedelta, timezone

today = date.today()
print("today:", today.isoformat(), today.strftime("%A"))
print("in 100 days:", today + timedelta(days=100))
moment = datetime(2030, 1, 1, 12, 0, tzinfo=timezone.utc)
print("until 2030:", moment - datetime.now(timezone.utc))
`,
  },
  {
    id: 'json',
    title: 'JSON',
    code: `import json

doc = {"name": "Ada", "languages": ["python", "math"], "born": 1815}
text = json.dumps(doc, indent=2)
print(text)
back = json.loads(text)
print(back["languages"][0])
back
`,
  },
  {
    id: 'regex',
    title: 'Regular expressions',
    code: `import re

text = "Order 17 shipped on 2026-12-21, order 42 on 2027-01-05."
print(re.findall(r"\\d{4}-\\d{2}-\\d{2}", text))
print(re.sub(r"order (\\d+)", r"#\\1", text, flags=re.I))
m = re.search(r"(?P<year>\\d{4})-(?P<month>\\d{2})", text)
m.groupdict()
`,
  },
  {
    id: 'sorting',
    title: 'Sorting',
    code: `people = [("Ann", 31), ("Bob", 25), ("Cy", 40), ("Di", 25)]
print(sorted(people, key=lambda p: (p[1], p[0])))
print(sorted(people, key=lambda p: p[1], reverse=True))

def bubble_sort(items):
    items = list(items)
    for i in range(len(items)):
        for j in range(len(items) - i - 1):
            if items[j] > items[j + 1]:
                items[j], items[j + 1] = items[j + 1], items[j]
    return items

bubble_sort([5, 2, 9, 1, 5, 6])
`,
  },
  {
    id: 'class',
    title: 'A simple class',
    code: `from dataclasses import dataclass

@dataclass
class Point:
    x: float
    y: float

    def distance_to(self, other):
        return ((self.x - other.x) ** 2 + (self.y - other.y) ** 2) ** 0.5

a, b = Point(0, 0), Point(3, 4)
print(a, b)
print("distance:", a.distance_to(b))
`,
  },
  {
    id: 'generators',
    title: 'Generators',
    code: `def primes():
    found = []
    n = 2
    while True:
        if all(n % p for p in found):
            found.append(n)
            yield n
        n += 1

from itertools import islice
print(list(islice(primes(), 15)))
print(sum(x * x for x in range(1, 11)))
`,
  },
  {
    id: 'input',
    title: 'Reading input()',
    stdin: 'Ada\n36\n',
    code: `# The lines of the "Input (stdin)" box are what input() reads.
name = input("Name? ")
age = int(input("Age? "))
print(f"{name} will be {age + 1} next year.")
`,
  },
  {
    id: 'files',
    title: 'Files in /data and /out',
    code: `import os

# Files you add with "Add files" are in /data. Files you write to /out can be downloaded.
print("in /data:", os.listdir("/data"))
with open("/out/report.txt", "w") as f:
    f.write("Hello from Python\\n")
print("wrote /out/report.txt")
`,
  },
];
