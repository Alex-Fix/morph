export interface Example { id: string; title: string; code: string; stdin?: string }

/** Short programs for the examples menu. The titles are English texts the page translates; the code stays as it is. */
export const EXAMPLES: readonly Example[] = [
  {
    id: 'hello',
    title: 'Hello, world',
    code: `const name = "Morph";
console.log(\`Hello, \${name}!\`);
console.log("JavaScript runs here, in your browser tab.");
`,
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci numbers',
    code: `function* fibonacci() {
  let [a, b] = [0n, 1n];
  for (;;) {
    yield a;
    [a, b] = [b, a + b];
  }
}

const first = [];
for (const n of fibonacci()) {
  if (first.length === 15) break;
  first.push(Number(n));
}
console.log(first.join(", "));

let i = 0;
for (const n of fibonacci()) {
  if (i++ === 200) {
    console.log("The 200th number has", String(n).length, "digits");
    break;
  }
}
`,
  },
  {
    id: 'arrays',
    title: 'Array methods',
    code: `const scores = [72, 95, 58, 88, 64, 91];
console.log("passed:", scores.filter((s) => s >= 60));
console.log("doubled:", scores.map((s) => s * 2));
console.log("total:", scores.reduce((sum, s) => sum + s, 0));
console.log("sorted:", scores.toSorted((a, b) => b - a));
console.log("best:", Math.max(...scores), "last:", scores.at(-1));
Object.groupBy(scores, (s) => (s >= 90 ? "A" : s >= 60 ? "pass" : "fail"));
`,
  },
  {
    id: 'class',
    title: 'A simple class',
    code: `class Account {
  #balance = 0;
  constructor(owner) {
    this.owner = owner;
  }
  deposit(amount) {
    if (amount <= 0) throw new RangeError("amount must be positive");
    this.#balance += amount;
    return this;
  }
  get balance() {
    return this.#balance;
  }
}

const acc = new Account("Ada").deposit(50).deposit(25);
console.log(acc.owner, "has", acc.balance);
try {
  acc.deposit(-5);
} catch (e) {
  console.log("refused:", e.message);
}
acc;
`,
  },
  {
    id: 'async',
    title: 'async and await with setTimeout',
    code: `const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function countdown(from) {
  for (let i = from; i > 0; i--) {
    console.log(i);
    await sleep(300);
  }
  console.log("Lift-off!");
}

countdown(3);
`,
  },
  {
    id: 'promise-all',
    title: 'Promise.all',
    code: `const task = (name, ms) =>
  new Promise((resolve) => setTimeout(() => resolve(\`\${name} done after \${ms} ms\`), ms));

const started = Date.now();
Promise.all([task("first", 300), task("second", 100), task("third", 200)]).then((results) => {
  results.forEach((r) => console.log(r));
  console.log("all finished in about", Math.round((Date.now() - started) / 100) * 100, "ms");
});
`,
  },
  {
    id: 'generators',
    title: 'Generators',
    code: `function* range(start, end, step = 1) {
  for (let i = start; i < end; i += step) yield i;
}

function* take(n, items) {
  for (const x of items) {
    if (n-- <= 0) return;
    yield x;
  }
}

console.log([...range(0, 10, 3)]);
console.log([...take(5, range(100, Infinity))]);
console.log(Iterator.from(range(1, 6)).map((x) => x * x).toArray());
`,
  },
  {
    id: 'map-set',
    title: 'Map and Set',
    code: `const text = "the quick brown fox jumps over the lazy dog the end";
const counts = new Map();
for (const word of text.split(" ")) counts.set(word, (counts.get(word) ?? 0) + 1);
console.log(counts);

const letters = new Set(text.replaceAll(" ", ""));
console.log(letters.size, "different letters");
const vowels = new Set("aeiou");
console.log("vowels used:", [...letters.intersection(vowels)].sort().join(""));
`,
  },
  {
    id: 'json',
    title: 'JSON',
    code: `const data = { name: "Morph", tools: ["json", "csv", "python"], private: true };
const text = JSON.stringify(data, null, 2);
console.log(text);

const back = JSON.parse(text);
back.tools.push("javascript");
console.log(back.tools.length, "tools");
try {
  JSON.parse("{ broken");
} catch (e) {
  console.log(e.name + ":", e.message);
}
`,
  },
  {
    id: 'regex',
    title: 'Regular expressions',
    code: `const log = "2026-12-01 ERROR disk full; 2026-12-02 INFO ok; 2026-12-03 ERROR timeout";
const re = /(?<date>\\d{4}-\\d{2}-\\d{2}) ERROR (?<what>[^;]+)/g;
for (const m of log.matchAll(re)) console.log(m.groups.date, "->", m.groups.what);
console.log("a-b_c d".replace(/[-_ ](.)/g, (_, c) => c.toUpperCase()));
console.log(/^[\\w.+-]+@[\\w-]+\\.[\\w.]+$/.test("ada@example.com"));
`,
  },
  {
    id: 'dates',
    title: 'Dates and times',
    code: `const launch = new Date(Date.UTC(2026, 11, 22, 9, 30));
console.log(launch.toISOString());
const later = new Date(launch.getTime() + 90 * 24 * 60 * 60 * 1000);
console.log("90 days later:", later.toISOString().slice(0, 10));
const days = Math.round((Date.UTC(2027, 0, 1) - launch.getTime()) / 86400000);
console.log(days, "days until 2027");
console.log("weekday:", ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][launch.getUTCDay()]);
`,
  },
  {
    id: 'bigint',
    title: 'Big integers (BigInt)',
    code: `let factorial = 1n;
for (let i = 1n; i <= 30n; i++) factorial *= i;
console.log("30! =", factorial);
console.log("2^100 =", 2n ** 100n);
console.log(Number.MAX_SAFE_INTEGER + 2, "vs", BigInt(Number.MAX_SAFE_INTEGER) + 2n);
`,
  },
  {
    id: 'prompt',
    title: 'Reading prompt()',
    code: `// Each line of the Input box answers one prompt(). After the last line, prompt() returns null.
const name = prompt("What is your name?");
let total = 0;
let line;
while ((line = prompt()) !== null) total += Number(line);
console.log(\`Hello, \${name}. The numbers add up to \${total}.\`);
`,
    stdin: 'Ada\n3\n4\n5\n',
  },
  {
    id: 'files',
    title: 'Files: sum a CSV column',
    code: `// Add a CSV file under "Input and files" and put its name here. Without one, a small sample is used.
const name = "sales.csv";
const csv = files.list().some((f) => f.name === name)
  ? files.text(name)
  : "item,amount\\napples,3.50\\npears,5.25\\nplums,2.00\\n";

const [header, ...rows] = csv.trim().split(/\\r?\\n/).map((line) => line.split(","));
const col = header.indexOf("amount");
const total = rows.reduce((sum, row) => sum + Number(row[col]), 0);
console.log(rows.length, "rows, total amount", total.toFixed(2));
console.log("Saved as", files.write("total.txt", \`total,\${total.toFixed(2)}\\n\`));
`,
  },
  {
    id: 'module',
    title: 'A module with top-level await',
    code: `// Top-level await makes this a module. Its last value is not shown; use console.log.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
console.log("waiting…");
await wait(200);
const { promise, resolve } = Promise.withResolvers();
setTimeout(() => resolve("resolved"), 100);
console.log(await promise);
`,
  },
];
