# Security and privacy

The app keeps inputs, prompts and results in tab memory. Save results before reloading. Version 4 does not read or add to older history databases. Clear browser site data to erase history left by version 2.

The Pages build serves assets from the site itself. Local research builds request models and tokenizer files from Hugging Face. Hosts can see connection metadata such as IP address, asset paths and timing. The app has no analytics, upload endpoint or embedded API keys.

Model and tokenizer revisions are pinned. The worker checks SHA-256 digests before use, including cache hits. These checks detect unexpected bytes relative to the installed registry. They cannot defend against a compromised application origin. Keep unrelated or untrusted scripts off the same origin.

The weight cache uses OPFS where supported, then Cache Storage or temporary memory. Verified range responses allow resuming incomplete transfers. OPFS reads and integrity checks use 4 MiB blocks. Clear model cache in Settings removes app-managed model files and tokenizer entries on the active storage backend. Browser HTTP caches are separate.

Inputs are limited to 20 MiB and 16 megapixels each, with an 8192 pixel side limit. A bounded header check precedes native decoding. Some uncommon image encodings may be rejected. Keep the browser up to date.

Report security problems privately to the maintainer. Include the OS, browser version and reproduction steps. Omit private images and prompts.
