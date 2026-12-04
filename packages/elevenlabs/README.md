# @zerodot/elevenlabs

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/elevenlabs/elevenlabs.svg" alt="ElevenLabs logo" width="48" height="48">

Generate speech from text, and list and inspect voices and models in ElevenLabs. Speech comes out as binary audio. Connect with an ElevenLabs API key.

## Install

In zerodot, go to **System > Nodes** and install **ElevenLabs**.

Manual: install `@zerodot/elevenlabs` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### ElevenLabs (`elevenlabs.api.node`)

- **Text to Speech**: generate
- **Voice**: list, get
- **Model**: list

**Generate speech.** Set **Voice ID** and **Text**. Both are required. Set **Model ID** to choose the model. If it is empty, the field is not sent. Set **Output Format**, for example `mp3_44100_128`, `pcm_16000`, or `ulaw_8000`. The format is sent as the `output_format` query value. The default is `mp3_44100_128`.

- **Voice Settings** is an object, for example `{ "stability": 0.5, "similarity_boost": 0.75 }`. It is sent as is.
- **Language Code** is an ISO 639-1 code, for example `en`.
- **Seed** is a whole number from 0 to 4294967295. It makes the output repeatable.

The audio goes to `binary.<Output Binary Field>`. The default field is `data`. The file name is `speech.<extension>`. The extension comes from the output format, for example `mp3_`, `pcm_`, `ulaw_`, `alaw_`, `opus_`, `aac_`, `flac_`, or `wav_`. If the format is not known, the node uses the content type of the answer. If that is not known either, the extension is `bin`.

**Voice.** **List** gets the voices. **Get** gets one voice by **Voice ID**, which is required. The ID is encoded in the URL path.

- **Search** filters the voices by text.
- **Page Size** sets the number of voices per request, from 1 to 100.
- **Next Page Token** starts at a page that a previous answer gave.
- **Return All** gets all pages. The node stops after 100 pages.
- When **Return All** is off, **Limit** sets the most voices to return. It is from 1 to 1000, and the default is 100. The node stops when it has enough voices.

**Model.** **List** gets the models. The output is one item for each model.

**Output.** Generate speech gives:

- `binary.<field>`: the audio file, with its name, type, and data.
- `requestId`, `historyItemId`, and `characterCost`: set only when ElevenLabs sends the matching headers.
- `outputFormat`, `contentType`, and `size` (in bytes).

Voice list gives `voices`, and `has_more`. It gives `next_page_token` when there is another page. It also gives the other fields of the last page of ElevenLabs. Model list gives one item for each model. Voice get gives the voice as ElevenLabs sends it.

**Binary data.** Generated audio is binary. The node does not read input binary data.

**Destructive operations.** The node has no operation that deletes or changes data in ElevenLabs.

**Errors.** The node stops with an error for a failed call. The message has the ElevenLabs message and the status code. It does not include the API key. For 401, 403, 404, and 429, the message also says what to check. The node does not retry a call.

**Timeout.** `timeoutMs` is the time for one call, in milliseconds. The default is 30000, and the range is 1 to 300000. A redirect is an error.

## Credentials

### ElevenLabs API key (`elevenlabs.api`)

- **API Key** (secret): your ElevenLabs API key.
- **Base URL**: the API base URL. The default is `https://api.elevenlabs.io`.

The node sends the key in the `xi-api-key` header. The test of the credential calls the models endpoint.

Setup:

1. Sign in to ElevenLabs.
2. Open your account settings and copy your API key.
3. In zerodot, create an **ElevenLabs API key** credential. Paste the key into **API Key**.
4. Leave **Base URL** as it is, or set it to another API base URL.
5. Run the credential test.

## License

AGPL-3.0-only
