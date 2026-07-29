const fs = require('fs');
const path = require('path');

function checkFileExists(filePath) {
  if (!fs.existsSync(filePath)) {
    console.error(`❌ File does not exist: ${filePath}`);
    return false;
  }
  const stats = fs.statSync(filePath);
  if (stats.size === 0) {
    console.error(`❌ File is empty: ${filePath}`);
    return false;
  }
  console.log(`✅ File exists and is non-empty: ${filePath}`);
  return true;
}

function main() {
  console.log("Starting build verification...\n");
  let passed = true;

  // 1. Check core project files
  const coreFiles = [
    'manifest.json',
    'newtab.html',
    'newtab.css',
    'newtab.js',
    'assets/logo.png',
    'assets/icon16.png',
    'assets/icon48.png',
    'assets/icon128.png',
    'quotes/genres_meta.json'
  ];

  for (const file of coreFiles) {
    if (!checkFileExists(path.join(__dirname, file))) {
      passed = false;
    }
  }

  // 2. Validate manifest.json syntax and values
  try {
    const manifestPath = path.join(__dirname, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.manifest_version !== 3) {
        console.error("❌ manifest.json must use manifest_version: 3");
        passed = false;
      } else {
        console.log("✅ manifest.json has valid manifest_version: 3");
      }
      if (manifest.chrome_url_overrides?.newtab !== "newtab.html") {
        console.error("❌ manifest.json does not override newtab correctly");
        passed = false;
      } else {
        console.log("✅ manifest.json has valid chrome_url_overrides.newtab");
      }
    }
  } catch (e) {
    console.error("❌ Failed to parse manifest.json:", e);
    passed = false;
  }

  // 3. Validate quotes and metadata integrity
  try {
    const metaPath = path.join(__dirname, 'quotes', 'genres_meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (!Array.isArray(meta)) {
        console.error("❌ genres_meta.json is not an array");
        passed = false;
      } else {
        console.log(`✅ genres_meta.json is valid array with ${meta.length} genres`);
        
        let missingGenres = 0;
        let invalidData = 0;
        
        for (const genre of meta) {
          if (!genre.id || !genre.name) {
            console.error(`❌ Genre object is missing id or name:`, genre);
            passed = false;
            continue;
          }
          
          const genreFilePath = path.join(__dirname, 'quotes', `${genre.id}.json`);
          if (!fs.existsSync(genreFilePath)) {
            console.error(`❌ Missing quotes file for genre: ${genre.id}`);
            missingGenres++;
            passed = false;
          } else {
            try {
              const quotes = JSON.parse(fs.readFileSync(genreFilePath, 'utf8'));
              if (!Array.isArray(quotes)) {
                console.error(`❌ Quotes file for ${genre.id} is not an array`);
                invalidData++;
                passed = false;
              } else if (quotes.length === 0) {
                console.error(`❌ Quotes file for ${genre.id} is empty`);
                invalidData++;
                passed = false;
              } else {
                const sample = quotes[0];
                if (!Array.isArray(sample) || sample.length < 2) {
                  console.error(`❌ Quotes format invalid for ${genre.id}. Expecting [quote, author]. Got:`, sample);
                  invalidData++;
                  passed = false;
                }
              }
            } catch (e) {
              console.error(`❌ Failed to parse quotes file for ${genre.id}:`, e);
              invalidData++;
              passed = false;
            }
          }
        }
        
        if (missingGenres === 0 && invalidData === 0) {
          console.log(`✅ Checked all ${meta.length} category JSON files and verified structure integrity!`);
        }
      }
    }
  } catch (e) {
    console.error("❌ Failed to parse genres_meta.json:", e);
    passed = false;
  }

  console.log("\n==========================================");
  if (passed) {
    console.log("🎉 BUILD VERIFICATION SUCCESSFUL!");
  } else {
    console.error("⛔ BUILD VERIFICATION FAILED. Review errors above.");
    process.exit(1);
  }
}

main();
