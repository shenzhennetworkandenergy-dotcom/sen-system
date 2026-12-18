# SEN English 1.2.0

This standalone Android app uses package `bd.com.sen.english` and installs alongside SEN ERP. It targets API 36 with a minimum of API 26. The APK has no network, storage or account permissions. WebView requires RECORD_AUDIO and MODIFY_AUDIO_SETTINGS for microphone capture and audio routing. The Android permission request is restricted to audio on the embedded origin when a learner taps the mic. The WebView loads only the APK assets through an intercepted HTTPS origin.

## Course and privacy

The exact same `public/english` files power the phone and the website preview at `/english/index.html`. The browser preview needs the website to load. The APK needs no website, login, language pack, speech engine or model download, even on first launch. Only progress, selected level, speed, review IDs and bookmarks are persisted on the device. Answers stay in memory.

`lessons.js` provides the lesson ID, ordered lines, teaching notes and alternate answers. Keep IDs and indices stable for existing bookmarks. Provide a matching MP3 for every line. The written exercises accept normalized reference answers and their listed variants. The coach uses nearest-neighbour classification with word and character-trigram TF-IDF features trained from the lesson examples at launch. It suggests the closest example and missing words. It cannot certify arbitrary grammar, grade pronunciation or answer general questions.

Piku gives instructions, meanings and feedback in Bengali. English speech is used for examples and questions. In the lessons, individual language buttons play one language, the playlist alternates Bengali and English, and the expandable teaching note has its own recording. Quizzes keep English-only audio so a translation cannot give away the answer.

The voice clips were synthesized locally using Piper with en_US-lessac-medium for English examples and bn_BD-google-medium (speaker 11) for Bengali narration. See public/english/VOICE-CREDITS.txt. The synthesis models are not packaged with the app. The Nunito and Noto Sans Bengali fonts and Lucide icons include their licenses. Piku is the original bird illustration for this app.

To update narration, edit narration.json and lessons.js. The vertical bars in narration.json separate Bengali speech from English examples. With piper-tts 1.9.2 and imageio-ffmpeg installed, run `python mobile/english/render-narration.py /path/to/bn_BD-google-medium.onnx /path/to/en_US-lessac-medium.onnx` from the repository root. Place the corresponding .onnx.json beside each local model. Pass optional clip stems to regenerate just those clips. The original English lesson, question and sample recordings are preserved.

## Speaking practice

`speaking.js` explains the prompt in Bengali, demonstrates the question in English, and invites a spoken answer in Bengali. It records at most eight seconds per tap and stops after a pause or a second tap. It sends 16 kHz mono PCM to an on-device worker. The last recording is held in memory for playback until the next attempt, question or exit. Spoken answers are never submitted to the site. Three guided questions use a restricted set of accepted patterns and pre-recorded Bengali feedback. Low-confidence results invite a retry.

The model is Alpha Cephei's `vosk-model-small-en-us-0.15` (Apache 2.0) from https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip. Original SHA-256 is `30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498`. Repack the folder as `model/` including subdirectories in a gzip tar archive at `public/english/speech/english015.tgz`. The worker extracts it into memory only. Regenerate the bundled WASM loader with `node mobile/english/prepare-voice.mjs path/to/vosk-browser/dist/vosk.js` using vosk-browser 0.0.8. The script replaces runtime code generation with closures for compatibility with strict web security policies. See `speech/LICENSE.txt` and `speech/NOTICE.txt`.

## Release

Use JDK 17, Android SDK 36, build-tools 36.0.0 and Gradle 8.13. Set `ANDROID_HOME` and `JAVA_HOME`. Use the dedicated English PKCS12 signing key (alias `english`) with `SEN_ENGLISH_KEYSTORE` and `SEN_ENGLISH_STORE_PASSWORD` in the build process environment. Keep the key and password outside the checkout. Securely back up both for future updates. Do not use the ERP signing key. The public certificate SHA-256 is `fccba98094e53a6fb6fa8b078495c1144d2f9c983b30d6fc603ff8a44588640f`.

From the repository root run the following commands.

```sh
gradle -p mobile/english assembleRelease lintRelease
apksigner verify --verbose --print-certs mobile/english/build/outputs/apk/release/SENEnglish-release.apk
zipalign -c -P 16 4 mobile/english/build/outputs/apk/release/SENEnglish-release.apk
```

Confirm the certificate, copy the verified APK to `public/downloads/sen-english-1.2.0.apk` and run `node mobile/english/test.mjs` and `node mobile/english/test-voice.mjs` with the local site running on port 3510 or set `ENGLISH_PREVIEW` to your local URL. Tests use Chrome and the project's playwright-core. The voice test feeds synthetic examples through a media stream and the actual speech model. Test recordings are outside the APK. Also install the release on a disposable Android emulator in airplane mode. Check first launch, microphone grant and denial, both audio speeds, coaching, a quiz, bookmarks and persistence after a restart. Check real speech and background noise on a physical handset before publication.

Bump the version code and name on updates. Change the versioned filename in the public download, Next headers, download component and test together. Avoid overwriting already distributed APKs.
