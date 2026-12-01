/**
 * A small, safe parser for function terms such as "x^2 - 2x + 1" or
 * "sin(x)/2". It never uses eval: the term is parsed into a tree once and then
 * evaluated for many x values. Supported: numbers (decimal point or comma),
 * x, pi/π, e, + - * / ^ (also · × ÷ ⋅ and ²/³), parentheses, implicit
 * multiplication ("2x", "3(x+1)", "x(x-1)") and the functions sin, cos, tan,
 * sqrt/wurzel, abs, ln, log, exp.
 */

type Node =
  | { k: "num"; v: number }
  | { k: "x" }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "fn"; name: string; a: Node };

const FUNCTIONS: Record<string, (value: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  wurzel: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};

type Token =
  | { k: "num"; v: number }
  | { k: "id"; v: string }
  | { k: "op"; v: string };

function tokenize(source: string): Token[] {
  const text = source
    .replace(/[·×⋅]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/π/g, "pi")
    .replace(/\*\*/g, "^");
  const tokens: Token[] = [];
  let index = 0;
  while (index < text.length) {
    const character = text[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    const number = /^\d+(?:[.,]\d+)?|^[.,]\d+/.exec(text.slice(index));
    if (number) {
      tokens.push({ k: "num", v: Number(number[0].replace(",", ".")) });
      index += number[0].length;
      continue;
    }
    const word = /^[a-zA-Z]+/.exec(text.slice(index));
    if (word) {
      // Split words like "xsin" or "2xx" into known identifiers.
      let rest = word[0].toLowerCase();
      while (rest) {
        const known = Object.keys(FUNCTIONS)
          .concat(["pi", "e", "x"])
          .sort((a, b) => b.length - a.length)
          .find(name => rest.startsWith(name));
        if (!known) throw new Error(`Unbekannter Name „${rest}“`);
        tokens.push({ k: "id", v: known });
        rest = rest.slice(known.length);
      }
      index += word[0].length;
      continue;
    }
    if ("+-*/^()".includes(character)) {
      tokens.push({ k: "op", v: character });
      index += 1;
      continue;
    }
    throw new Error(`Unerwartetes Zeichen „${character}“`);
  }
  return tokens;
}

function parseTokens(tokens: Token[]): Node {
  let position = 0;
  const peek = () => tokens[position];
  const isOp = (value: string) => {
    const token = peek();
    return token?.k === "op" && token.v === value;
  };
  const startsFactor = () => {
    const token = peek();
    return (
      token !== undefined &&
      (token.k === "num" || token.k === "id" || (token.k === "op" && token.v === "("))
    );
  };

  function expression(): Node {
    let node = term();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[position++] as { v: "+" | "-" }).v;
      node = { k: "bin", op, a: node, b: term() };
    }
    return node;
  }
  function term(): Node {
    let node = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = (tokens[position++] as { v: "*" | "/" }).v;
        node = { k: "bin", op, a: node, b: unary() };
      } else if (startsFactor()) {
        // Implicit multiplication: 2x, 3(x+1), x sin(x)
        node = { k: "bin", op: "*", a: node, b: power() };
      } else return node;
    }
  }
  function unary(): Node {
    if (isOp("-")) {
      position += 1;
      return { k: "neg", a: unary() };
    }
    if (isOp("+")) {
      position += 1;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (isOp("^")) {
      position += 1;
      // Right associative; the exponent may carry its own sign.
      return { k: "bin", op: "^", a: base, b: unary() };
    }
    return base;
  }
  function primary(): Node {
    const token = tokens[position++];
    if (!token) throw new Error("Der Term endet unerwartet");
    if (token.k === "num") return { k: "num", v: token.v };
    if (token.k === "id") {
      if (token.v === "x") return { k: "x" };
      if (token.v === "pi") return { k: "num", v: Math.PI };
      if (token.v === "e") return { k: "num", v: Math.E };
      if (!isOp("(")) {
        // sin x
        return { k: "fn", name: token.v, a: power() };
      }
      position += 1;
      const argument = expression();
      if (!isOp(")")) throw new Error("Schließende Klammer fehlt");
      position += 1;
      return { k: "fn", name: token.v, a: argument };
    }
    if (token.v === "(") {
      const inner = expression();
      if (!isOp(")")) throw new Error("Schließende Klammer fehlt");
      position += 1;
      return inner;
    }
    throw new Error(`Unerwartetes Zeichen „${token.v}“`);
  }

  const result = expression();
  if (position < tokens.length) throw new Error("Der Term enthält überzählige Zeichen");
  return result;
}

function evaluate(node: Node, x: number): number {
  switch (node.k) {
    case "num":
      return node.v;
    case "x":
      return x;
    case "neg":
      return -evaluate(node.a, x);
    case "fn":
      return FUNCTIONS[node.name](evaluate(node.a, x));
    case "bin": {
      const a = evaluate(node.a, x);
      const b = evaluate(node.b, x);
      switch (node.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return a / b;
        case "^":
          return Math.pow(a, b);
      }
    }
  }
}

/** Compiles a function term; throws an Error with a German message if invalid. */
export function compileFunction(source: string): (x: number) => number {
  const cleaned = source.trim().replace(/^(?:[a-z]\s*\(\s*x\s*\)|y)\s*=\s*/i, "");
  if (!cleaned) throw new Error("Der Funktionsterm ist leer");
  if (cleaned.length > 300) throw new Error("Der Funktionsterm ist zu lang");
  const tree = parseTokens(tokenize(cleaned));
  return x => evaluate(tree, x);
}
