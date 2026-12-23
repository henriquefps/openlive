# Notifications in the Android app

The Android app can notify people while it is closed: someone mentions them in a chat, or a stream
starts in a room they can enter. Google delivers these messages, through a Firebase project that you
create and own. It is free, needs no card, and takes about ten minutes.

Google sees that your server sent something to a phone. It does not see messages or names: the phone
asks your server for those.

Without this, everything else works and the app says that the server sends no notifications.

## 1. Create the project

1. Open [console.firebase.google.com](https://console.firebase.google.com) and sign in with a Google
   account. Any account works; it becomes the owner of the project.
2. Choose **Create a project** (or **Add project**).
3. Type a name, for example `Openlive`, accept the terms and continue.
4. Google may offer an AI assistant and Google Analytics. Turn both off: Openlive uses neither.
5. Choose **Create project**, wait, and choose **Continue**.

## 2. Add the app and get the first file

1. On the project's page choose the **Android** icon (or **Add app**, then **Android**).
2. In **Android package name** type exactly `dev.hfps.openlive`. Leave the other fields empty.
3. Choose **Register app**.
4. Choose **Download google-services.json** and keep the file.
5. Skip the remaining steps of that page (**Next**, **Next**, **Continue to console**). They are for
   people who build an app; yours is already built.

## 3. Get the second file

1. Choose the gear next to **Project Overview**, then **Project settings**.
2. Open the **Service accounts** tab.
3. Choose **Generate new private key**, then **Generate key**. A second `.json` file downloads.

This file is a password: whoever has it can send notifications to your users' phones. Do not share it,
and delete it from your computer after step 4.

## 4. Give both files to your server

1. Open your server in a browser as the platform admin: **Platform settings**, **Android
   notifications**.
2. Under **google-services.json** choose the first file. Under **Service account key** choose the
   second one.
3. **Save**. The server asks Google whether the key works before it keeps it. It is stored encrypted.

If the page says that the instance keeps its keys as Worker secrets, use those instead. In
`apps/api/.secrets.production` fill in these two lines (add them if they are not there) and run the
setup again ([self-host.md](self-host.md)). Each file goes on one line, between single quotes;
`jq -c . <file>` prints it that way:

```sh
FIREBASE_GOOGLE_SERVICES='{"project_info":...}'
FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'
```

## 5. Try it

1. On your phone, open the Openlive app and sign in to your server with your admin account. Allow
   notifications when Android asks.
2. Back in the browser, on the same page, choose **Send me a test notification**.

It should arrive within seconds. If not:

| The page says                             | What to do                                                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| None of your phones is registered         | In the app: Settings, Notifications. It must be on for this server, and the app must be signed in to the same account. |
| Google refused the service account key    | The key was deleted, or the project was. Do step 3 again and save the new file.                                        |
| The two files are from different projects | Download both again from the same project.                                                                             |
| Google accepted it, but nothing shows     | Check the phone's settings for Openlive, and that Do Not Disturb is off.                                               |

Everyone else gets notifications by opening the app: it registers by itself, and each person can turn
them off, by kind or for the whole server, in the app's settings.

## Good to know

- **A narrower key.** The key from step 3 can manage the whole Firebase project. If the project has
  other uses, create a service account in the Google Cloud console with only the role **Firebase Cloud
  Messaging API Admin**, and use a key of that one.
- **To stop:** remove the project on the same page (or delete the two secrets). You can then delete
  the Firebase project.
- **Another project later:** save its two files over the old ones. Phones move to it the next time the
  app opens.
- **The web app has notifications of its own**, on computers, Android and iPhones, with nothing for you
  to set up ([self-host.md](self-host.md#notifications-in-the-web-app)). Someone with the Android app
  and the web app on one phone gets both, each with its own switches.
