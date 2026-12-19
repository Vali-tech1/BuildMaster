const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);

// Windows cloud placeholders can look like symlinks in directory listings.
// These files are never Metro modules. Expo still loads .env before bundling.
const root = __dirname.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
config.resolver.blockList.push(
  new RegExp(
    "^" +
      root +
      "[\\\\/](?:(?:projekti-im|supabase|dist|tests|\\.expo|\\.vscode|\\.git)(?:[\\\\/]|$)|\\.env(?:\\..*)?$|\\.gitignore$|LICENSE$|[^\\\\/]+\\.md$)",
  ),
);
module.exports = config;
