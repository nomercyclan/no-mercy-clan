# Firebase features and deployment review

The site now contains source for callable Cloud Functions and proposed Firestore
rules. Neither the rules nor functions have been deployed by this change. The
repository does not contain the currently deployed rules, so compare
`firestore.rules` against the Firebase Console rules before deploying anything.

## Permission map in the proposed rules

The UIDs below are the existing IDs already used by the website:

| Account | UID | Proposed website permissions |
| --- | --- | --- |
| NM MERCY | `RHAxE9dkqHXSfW8ACXLkb2nwrCv2` | Scrims |
| NM BOKKIE | `gA3oBA69YaMIHqvnfpNaK3whlaj2` | Full editor; top admin |
| NM LIEFLING | `fxIVFbAhgdWP17Me7DYRRfH4poD3` | Full editor; top admin |
| NM TROJAN | `smq6g4kWo4hSJ2S6tUohnAiMQJk2` | Full editor; top admin; AI editor |
| NM PSYCHO | `4brOJuHwafhVPYC8uveE1niwnmh2` | Full editor |
| NM OROCHIMARU | `ZbcFhDb1lMbWCeD4HfJcvJ0Vz7m2` | Full editor |

Public visitors can read public site data and submit an IGN-only application.
Only the six listed UIDs can read applications. Client writes to applications
after creation, public statistics, editor drafts, likes, and rate-limit records
are denied. Website data documents are not deleted by these rules. Firebase
Admin SDK calls from the Cloud Functions are server-side and bypass Firestore
rules; sensitive callable functions therefore verify Trojan's UID themselves.

The visitor counter increments once per source IP per UTC day and is rate
limited. Likes are idempotent for a browser-stored identifier and rate limited
per source IP. These measures discourage casual duplicate clicks and reload
inflation; they are not a substitute for Firebase App Check and do not prevent
deliberate abuse from multiple browser identities or networks.

## Configure the AI service

The backend accepts an HTTPS endpoint compatible with the OpenAI Chat
Completions request/response format. The endpoint and model are deployment-time
Firebase parameters; credentials are a Firebase Secret and are never placed in
the website:

1. Choose a provider and endpoint/model compatible with that interface.
2. Set the Firebase Secret named `AI_API_KEY`.
3. Configure `AI_API_URL` and `AI_MODEL` when prompted during the Functions
   deployment.
4. Configure Firebase App Check and enable enforcement before making the
   public callable endpoints broadly available. The current callable options
   do not yet enforce App Check because no site key/provider is configured in
   the repository.

The visitor assistant and Trojan editor return a configuration error until
these settings exist. `requestSiteEdit` and `approveSiteEdit` independently
verify the authenticated Trojan UID. The editor stores a private, expiring
draft; website writes only happen after Trojan explicitly approves that draft.
Approved image edits add a new gallery image or change the homepage wallpaper;
they never delete or replace an existing member upload or profile picture.

## Preserve existing Firebase data

The website's existing Firebase project configuration, authentication accounts,
Cloudinary account/preset, media, profile pictures, and Firestore collections
are not replaced by this change. The page no longer writes an empty tournament
value to browser storage on load. The proposed rules preserve existing public
content reads and the account permissions visible in the current client code,
but rules do not migrate or delete any records. Review current deployed rules
and test all six accounts and visitor application privacy before deployment.

Deployments are intentionally not part of this pull request.
