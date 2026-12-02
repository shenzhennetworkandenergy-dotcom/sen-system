# Monitor My System

From **Admin → Insights and System → Monitor My System**, register a camera with a name, section, and source type. Copy the one-time publish address to the camera or relay's settings and keep it private. Refresh status after the first connection. Select a camera in the directory to watch its HLS stream.

| Source | Connect it |
| --- | --- |
| IP camera | Use the device's custom RTMPS destination. An RTSP-only device needs an on-site relay. |
| CCTV | Use an authorized channel on an existing DVR or NVR, or a compatible encoder for analog video. Publish it using an on-site relay unless the recorder supports direct push. |
| Cloud camera | Use a stream export or API the provider officially offers to the account owner, then publish it through a relay. A provider's app or share page alone does not supply a video stream. |

For browser playback, publish **H.264** video. If audio is needed and authorized, send AAC. The registry stores a SHA-256 hash of each randomly generated camera key. Neither the registry nor the video is public. Registration writes an audit entry without the key. This module is live view only.

### Connect an RTSP-only camera or recorder

Run the relay on a computer that can reach the camera or DVR/NVR over the site's network. Register the source in SEN ERP and copy the **Private publish address**. For a source that already provides H.264, an FFmpeg relay can use:

```powershell
ffmpeg -rtsp_transport tcp -i '<authorized RTSP URL>' -map 0:v:0 -an -c:v copy -f flv '<private publish address>'
```

Configure and keep the real addresses on the relay. For a cloud camera, obtain the authorized feed URL from the provider and configure that feed as the relay input. With the relay running, refresh the camera status in SEN ERP and select the camera to watch.

## Local demonstration

Run this only with an isolated local Supabase stack. Apply `202611250001_monitor_my_system.sql` to that stack and use the existing synthetic local Admin. Start Next.js on **127.0.0.1:3004** with the local Supabase values and these process settings:

```
MONITOR_MEDIA_PUBLISH_BASE=rtmp://127.0.0.1:19355
MONITOR_MEDIA_HLS_ORIGIN=http://127.0.0.1:18888
MONITOR_MEDIA_CONTROL_ORIGIN=http://127.0.0.1:19997
```

Run MediaMTX with [the local configuration](../scripts/monitor-my-system.mediamtx.local.yml). It listens only on loopback. A synthetic FFmpeg H.264 feed or an authorized sender can publish to the address issued by Add Camera. The app serves the playlist and segments under the same ERP login.

## Isolated VPS pilot

Use a separate MediaMTX service on the same host, with loopback-only HLS and Control API. Use `hlsVariant: lowLatency` with one-second HLS segments and 500 ms parts. The ERP playback endpoint forwards validated HLS reload directives to the private MediaMTX service. Give publishers an **RTMPS** hostname and a trusted TLS certificate, use the module's media authorization endpoint, and expose only the TLS ingest port and the ERP's usual HTTPS service. Deny duplicate publishers. Leave recording disabled unless independently configured. Test each target firmware/relay against an isolated receiver before rollout, including reconnection after power or network loss. Each new Wi-Fi network still needs its connection details set on the device or relay.

Use a separate app installation and dedicated non-production Supabase project with its own keys, admin account and compatible base schema. Apply the camera registry migration to that project and confirm the Admin route and camera permissions there. Build with `npm ci` and `npm run build`, including the pilot Supabase public values at build time. Start the app with `npm run start -- --hostname 127.0.0.1 --port 3014` using those same environment values at runtime.

Use [the pilot MediaMTX configuration](../scripts/monitor-my-system.mediamtx.pilot.yml) from a private directory that contains the ingest certificate chain (`ingest.crt`) and its private key (`ingest.key`). The template binds each endpoint to loopback for preflight. Set these app values for a same-host preflight:

```
MONITOR_MEDIA_PUBLISH_BASE=rtmps://127.0.0.1:19376
MONITOR_MEDIA_HLS_ORIGIN=http://127.0.0.1:18889
MONITOR_MEDIA_CONTROL_ORIGIN=http://127.0.0.1:19998
```

For off-site ingest, set the publish base to the approved public hostname and port, use a matching certificate trusted by the relay, and change the RTMPS listener bind address in the pilot service's copy. Keep the pilot app on loopback with a private SSH tunnel for owner review, or give it its own approved HTTPS hostname. Keep HLS and Control API on loopback. Register a dedicated trial camera using the pilot Admin account. Test a synthetic H.264 feed, guest rejection, restart recovery, and playback from the pilot app before connecting the Hikvision camera. The site relay can copy H.264 or transcode H.265 to H.264 after confirming the camera firmware's RTSP output.
