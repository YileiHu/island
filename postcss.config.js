import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

// Resolve both authored queries and Tailwind motion-safe/reduce utilities
// against the same live preference as JS. Leave vendor styles untouched.
const motionPreference = {
  postcssPlugin: "island-motion",
  OnceExit(root) {
    if (root.source?.input.file?.includes("node_modules")) return;
    root.walkAtRules("media", rule => {
      const match = /^\(prefers-reduced-motion:\s*(reduce|no-preference)\)$/.exec(rule.params);
      if (!match) return;
      rule.name = "scope";
      rule.params = `(html[data-motion="${match[1] === "reduce" ? "reduce" : "full"}"])`;
    });
  },
};

export default { plugins: [tailwindcss(), autoprefixer(), motionPreference] };
