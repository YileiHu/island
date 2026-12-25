// Reuse and style checks for Island's renderer source.
//
// Used by scripts/ai/check-docs.mjs (section 14). The goal is to make
// "reuse the existing control / helper / token" a hard gate instead of a
// convention that only lives in prose:
//
//   - no Tailwind palette classes or bare hex colors in components
//   - no native `type="number"` inputs (use NumericInput)
//   - no duplicate value exports across shared modules
//   - every shared component must be listed in docs/guides/ui-kit.md
//
// The card placement rule uses Vite's JSX parser to inspect component ancestry.

import path from "node:path";
import { parseSync, Visitor } from "vite";
import { read, walk } from "./reference.mjs";

// Files that are the source of color data, not consumers of the palette.
// Keep this list short and always document why a file is exempt.
const COLOR_DATA_FILES = new Map([
  ["src/shared/themes.ts", "theme surface/accent data"],
  ["src/shared/mdPalettes.ts", "per-theme note heading/bold palettes"],
  ["src/shared/settings.ts", "default markdown heading/bold colors"],
  ["src/lib/colors.ts", "tag/resource color palette"],
  ["src/components/pdf/pdfjs.ts", "PDF canvas white background"],
]);

// DropdownMenu is a low-level primitive, not the way to build a picker. Value
// selection must go through SelectButton; only these files build a custom menu,
// each for a reason that is not "choose a value from a list".
const DROPDOWN_MENU_FILES = new Map([
  ["src/components/DateField.tsx", "anchored calendar grid and date presets"],
  ["src/components/SelectButton.tsx", "standard select trigger"],
  ["src/components/ContextMenu.tsx", "right-click menu items"],
  ["src/components/ToolbarControls.tsx", "shared toolbar primary create button with optional dropdown commands"],
  ["src/components/BatchActionBar.tsx", "batch action menu"],
  ["src/components/ChipTabs.tsx", "overflow more-menu"],
  ["src/components/ThemeQuickMenu.tsx", "theme picker menu"],
  ["src/components/canvas/CanvasGridControls.tsx", "whiteboard background, live grid spacing and minimap controls"],
  ["src/components/toolbar/AppToolbar.tsx", "toolbar overflow menu"],
  ["src/components/editor/BlockToolbar.tsx", "container command overflow menu"],
  ["src/components/editor/NoteEditor.tsx", "note toolbar insert command menu"],
  ["src/components/library/LibrarySortMenu.tsx", "shared PDF and gallery sort field and direction commands"],
  ["src/components/MonthJump.tsx", "gallery month navigation"],
  ["src/components/library/LibraryViewControls.tsx", "shared library layout and display commands"],
  ["src/components/library/LibraryImport.tsx", "shared PDF and gallery file and folder import commands"],
  ["src/dev/ControlShowcase.tsx", "control showcase demo"],
]);

const DROPDOWN_IMPORT_RE =
  /import\s*\{[^}]*\bDropdownMenu\b[^}]*\}\s*from\s*["'][^"']*DropdownMenu["']/;

const PALETTE_COLORS =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PALETTE_UTILITIES =
  "bg|text|border|border-[trblxy]|ring|ring-offset|from|via|to|fill|stroke|divide|outline|decoration|placeholder|accent|caret|shadow";
const PALETTE_RE = new RegExp(
  `\\b(?:${PALETTE_UTILITIES})-(?:${PALETTE_COLORS})-\\d{2,3}\\b`,
  "g",
);
const NEUTRAL_RE =
  /\b(?:bg|text|border|border-[trblxy]|ring|fill|stroke|divide)-(?:white|black)\b/g;
const HEX_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const NATIVE_NUMBER_RE = /type\s*=\s*["']number["']/g;

/** Blank out comments while preserving line numbers. */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function matches(text, regex) {
  const out = [];
  regex.lastIndex = 0;
  for (const match of text.matchAll(regex)) {
    out.push({ value: match[0], line: lineOf(text, match.index) });
  }
  return out;
}

function valueExports(text) {
  const names = new Set();
  for (const match of text.matchAll(
    /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(match[1]);
  }
  for (const match of text.matchAll(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(match[1]);
  }
  return [...names];
}

function sourceFiles() {
  return walk("src", [".ts", ".tsx"]).filter((file) => !file.endsWith(".d.ts"));
}

function checkStyleRules() {
  const errors = [];

  for (const file of sourceFiles()) {
    const clean = stripComments(read(file));

    if (file.endsWith(".tsx")) {
      for (const match of matches(clean, /\b(?:transition-all|duration-\d+)\b/g)) {
        errors.push(`${file}:${match.line}: use explicit transition properties and motion tokens instead of "${match.value}" (docs/guides/motion.md)`);
      }
    }
    for (const match of matches(clean, PALETTE_RE)) {
      errors.push(
        `${file}:${match.line}: hardcoded tailwind palette class "${match.value}"; use semantic tokens (docs/guides/ui-kit.md)`,
      );
    }
    for (const match of matches(clean, NEUTRAL_RE)) {
      errors.push(
        `${file}:${match.line}: hardcoded "${match.value}"; use semantic tokens (docs/guides/ui-kit.md)`,
      );
    }
    if (!COLOR_DATA_FILES.has(file)) {
      for (const match of matches(clean, HEX_RE)) {
        errors.push(
          `${file}:${match.line}: hardcoded color "${match.value}"; use semantic tokens, or add the file to COLOR_DATA_FILES in scripts/ai/lib/reuse.mjs`,
        );
      }
    }
    for (const match of matches(clean, NATIVE_NUMBER_RE)) {
      errors.push(
        `${file}:${match.line}: native type="number"; use NumericInput (src/components/NumericInput.tsx) or explain the exception in scripts/ai/lib/reuse.mjs`,
      );
    }
  }

  return { errors };
}

function checkDuplicateExports() {
  const errors = [];
  const files = [
    ...walk("src/lib", [".ts", ".tsx"]),
    ...walk("src/components", [".ts", ".tsx"]),
    ...walk("src/shared", [".ts", ".tsx"]),
  ];
  const owners = new Map();

  for (const file of files) {
    for (const name of valueExports(stripComments(read(file)))) {
      if (!owners.has(name)) owners.set(name, []);
      owners.get(name).push(file);
    }
  }

  for (const [name, list] of [...owners.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (list.length < 2) continue;
    errors.push(
      `duplicate export "${name}" in ${list.join(" and ")}; reuse one implementation or rename before adding a second copy`,
    );
  }

  return { errors };
}

function checkSharedComponentDocs() {
  const errors = [];
  const uiKit = read("docs/guides/ui-kit.md");
  const shared = walk("src/components", [".tsx"]).filter(
    (file) => path.posix.dirname(file) === "src/components",
  );

  for (const file of shared) {
    const name = path.posix.basename(file, ".tsx");
    if (!uiKit.includes(name)) {
      errors.push(
        `${file}: new shared component is not listed in docs/guides/ui-kit.md (add a row, or move it under src/components/<module>/ if it is module-private)`,
      );
    }
  }

  return { errors };
}

function checkDropdownUsage() {
  const errors = [];
  for (const file of sourceFiles()) {
    if (DROPDOWN_MENU_FILES.has(file)) continue;
    if (DROPDOWN_IMPORT_RE.test(stripComments(read(file)))) {
      errors.push(
        `${file}: imports DropdownMenu directly. Value pickers must use SelectButton (docs/guides/ui-kit.md); a genuinely custom menu must be registered in DROPDOWN_MENU_FILES in scripts/ai/lib/reuse.mjs with a reason.`,
      );
    }
  }
  return { errors };
}

function checkSegmentedTogglePlacement() {
  const errors = [];

  for (const file of sourceFiles().filter((file) => file.endsWith(".tsx"))) {
    const text = read(file);
    if (!text.includes("SegmentedToggle")) continue;
    const { program, errors: parseErrors } = parseSync(file, text);
    if (parseErrors.length) {
      errors.push(`${file}: could not validate card placement: ${parseErrors[0].message}`);
      continue;
    }
    const toggles = new Set(["SegmentedToggle"]);
    const cardAliases = new Set();
    for (const statement of program.body) {
      if (statement.type !== "ImportDeclaration") continue;
      const localName = statement.specifiers.find((item) => item.type === "ImportDefaultSpecifier")?.local.name;
      if (!localName) continue;
      const component = path.posix.basename(statement.source.value, ".tsx");
      if (component === "SegmentedToggle") toggles.add(localName);
      if (component.endsWith("Card")) cardAliases.add(localName);
    }

    const cards = [];
    const tagName = ({ openingElement: { name } }) => name.type === "JSXMemberExpression" ? name.property.name : name.name;
    const isCard = (name) => name?.endsWith("Card") || cardAliases.has(name);
    new Visitor({
      JSXElement(node) {
        const name = tagName(node);
        const card = cards.at(-1);
        if (card && toggles.has(name)) {
          const line = lineOf(text, node.start);
          errors.push(`${file}:${line}: SegmentedToggle belongs outside ${card}; place it in the page toolbar (docs/guides/ui-kit.md).`);
        }
        if (isCard(name)) cards.push(name);
      },
      "JSXElement:exit"(node) {
        if (isCard(tagName(node))) cards.pop();
      },
    }).visit(program);
  }

  return { errors };
}

// Only DOM attributes are hints. Modal/ItemRow titles are application content.
function checkTooltips() {
  const errors = [];
  const entries = new Set(["src/main.tsx", "src/dev/ControlShowcase.tsx"]);
  for (const file of sourceFiles()) {
    const text = read(file);
    if (!entries.has(file) && !/title|TooltipLayer/i.test(text)) continue;
    const { program, errors: parseErrors } = parseSync(file, text);
    if (parseErrors.length) {
      errors.push(file + ": could not validate tooltips: " + parseErrors[0].message);
      continue;
    }
    let layers = 0;
    const report = node => errors.push(file + ":" + lineOf(text, node.start) +
      ": native title tooltip; use data-tooltip on DOM elements or Button title (docs/guides/ui-kit.md).");
    const key = node => node?.name ?? node?.value;
    const hasTitle = node => node?.type === "ObjectExpression" &&
      node.properties.some(p => key(p.key) === "title");
    const markup = node => {
      if (/\stitle\s*=\s*["']|<title[ >]/i.test(node.value?.raw ?? node.value)) report(node);
    };
    new Visitor({
      JSXOpeningElement(node) {
        const name = node.name.name;
        if (name === "TooltipLayer") layers++;
        if (!name || !/^[a-z]/.test(name)) return;
        if (name === "title" || node.attributes.some(a =>
          a.name?.name?.toLowerCase() === "title" || hasTitle(a.argument))) report(node);
      },
      AssignmentExpression(node) {
        const left = node.left;
        if (left.type === "MemberExpression" && key(left.property) === "title" &&
            left.object.name !== "document") report(node);
      },
      CallExpression(node) {
        const method = key(node.callee.property);
        if (["setAttribute", "attrSet", "attrPush"].includes(method) &&
            (node.arguments[0]?.value === "title" || node.arguments[0]?.elements?.[0]?.value === "title")) report(node);
        if (method === "createElement" && typeof node.arguments[0]?.value === "string" &&
            hasTitle(node.arguments[1])) report(node);
      },
      Property(node) {
        if (key(node.key) === "attributes" && hasTitle(node.value)) report(node);
      },
      Literal(node) { if (typeof node.value === "string") markup(node); },
      TemplateElement: markup,
    }).visit(program);
    if (layers !== Number(entries.has(file))) {
      errors.push(file + ": mount exactly one TooltipLayer at each window entry only.");
    }
    entries.delete(file);
  }
  for (const file of entries) errors.push(file + ": missing tooltip entry.");
  return errors;
}

function checkToolbarLayout() {
  const errors = [];
  const slots = new Set(["controls", "actions", "trailing", "tabs"]);
  for (const file of sourceFiles().filter(file => file.endsWith(".tsx"))) {
    const shared = /\/(AppToolbar|ToolbarControls|SelectionToolbar|LibraryGroupActions)\.tsx$/.test(file);
    const text = read(file);
    if (!shared && !text.includes("useToolbarContribution")) continue;
    const inspect = node => new Visitor({
      JSXAttribute(attr) {
        if (attr.name?.name !== "className") return;
        const classes = text.slice(attr.start, attr.end);
        if (/\b(?:w-px|divide-x|border-[lr])\b/.test(classes)) {
          errors.push(`${file}:${lineOf(text, attr.start)}: toolbar groups use spacing, not vertical rules (docs/architecture/renderer.md).`);
        }
      },
      JSXOpeningElement(el) {
        if (el.name.name === "Columns3" && !file.endsWith("/ToolbarControls.tsx")) {
          errors.push(`${file}:${lineOf(text, el.start)}: reuse ToolbarSplitButton for split actions.`);
        }
      },
    }).visit(node);
    const { program } = parseSync(file, text);
    if (shared) inspect(program);
    else new Visitor({
      Property(node) {
        if (slots.has(node.key.name)) inspect(node.value);
      },
    }).visit(program);
  }
  return errors;
}

export function checkReuse() {
  const style = checkStyleRules();
  const duplicates = checkDuplicateExports();
  const docs = checkSharedComponentDocs();
  const dropdowns = checkDropdownUsage();
  const segmented = checkSegmentedTogglePlacement();
  return {
    errors: [...style.errors, ...duplicates.errors, ...docs.errors, ...dropdowns.errors, ...segmented.errors, ...checkTooltips(), ...checkToolbarLayout()],
    warnings: [],
    checkedFiles: sourceFiles().length,
  };
}
