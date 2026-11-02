# Team radio as text

[Back to README](../README.md#guides)

The server writes down what is said on team radio and translates it into German, on your own machine: [Whisper](https://github.com/openai/whisper) for speech recognition and [Opus-MT](https://github.com/Helsinki-NLP/Opus-MT) for the translation, run with [transformers.js](https://github.com/huggingface/transformers.js). Nothing is sent to an online service.

- The models are downloaded from Hugging Face the first time they are needed and kept in `DATA_DIR/models`: about 0.8 GB, or 240 MB on a smaller machine (see below).
- Speech recognition uses Whisper small.en on a machine with at least 4 CPU cores and 6 GB of memory (a container's limit counts), and the smaller base.en elsewhere. small.en gets names, numbers and penalties right far more often; `RADIO_ASR_MODEL` picks one yourself.
- The models run in a separate process that starts with the first clip and ends after 10 minutes without work. While it runs it needs about 1.6 GB of memory with small.en (0.8 GB with base.en), which is all given back when it ends.
- Measured on 4 CPU cores with small.en: about 9 seconds for 10 seconds of radio, or about 5 seconds with `RADIO_FAST=on` (about twice the memory); base.en takes about half that. A race has one or two clips a minute, so new clips usually have text within seconds.
- The recognition makes mistakes, especially with engine noise and accents. Drivers' and teams' names are corrected using the session's entry list, and common racing terms are corrected before and after translation. The translation goes sentence by sentence, with racing slang put in plain English first ("box this lap", "the mediums", "a 10 second penalty"), and talks to the driver as "du", as the team does. The panel says that the text is machine-made; in the German interface, the original is in the tooltip and the **DE** chip switches between the two.

The Docker image includes the speech packages for amd64 and arm64 (about 65 MB); build with `--build-arg WITH_RADIO=false` for an image without them. Running from source, install them with `npm --prefix apps/server/radio-ml ci`; without them, team radio stays audio only.
