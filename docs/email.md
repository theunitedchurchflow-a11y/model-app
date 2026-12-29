# Email

RelateDB sends an email when a project is shared with someone. A person with an account gets the link to the project. A person without one gets an invitation, whose link works for 14 days and lets them create an account and open the project. Email is optional. Without it, sharing works and the Share window says that no email was sent.

`EMAIL_PROVIDER` chooses how emails are sent:

| Value | Sends through | Comes from |
| --- | --- | --- |
| `smtp` | An SMTP account, such as Gmail with an app password | `SMTP_USER`, or `EMAIL_FROM_ADDRESS` |
| `apps_script` | A Google Apps Script web app | The Google account that owns the script |
| `none` | Nothing is sent | |

With `EMAIL_FALLBACK=true`, the other one is tried when the chosen one fails, if it is set up too. All settings are listed in `server/.env.example`.

**On Render's free plan use `apps_script`.** That plan blocks the SMTP ports. Render asks for the values that `render.yaml` leaves open only when the Blueprint is first created. For a service that already existed, add `EMAIL_APPS_SCRIPT_URL` and `EMAIL_APPS_SCRIPT_TOKEN` yourself, under Environment.

Links in emails start with `APP_URL`. Without it, the first address of `CORS_ORIGINS` is used. A copy that runs on your computer therefore sends links to `localhost`, which only work for you.

## Gmail over SMTP

1. Turn on 2-Step Verification for the Google account, then create an app password.
2. Set `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER` and `SMTP_PASS`.

## Google Apps Script

1. Create a project at script.google.com and paste the script below.
2. Under Project Settings, Script properties, add `MAIL_TOKEN` with a long random value.
3. Choose Deploy, New deployment, Web app. Execute as **Me**, and give access to **Anyone**.
4. Put the address that ends in `/exec` in `EMAIL_APPS_SCRIPT_URL`, and the token in `EMAIL_APPS_SCRIPT_TOKEN`.

After changing the script, deploy a new version, or the old code keeps running. A script that another app already uses works too, if it takes the same fields.

```javascript
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    // Without the token, anyone who learns the address could send email from this account.
    var expected = PropertiesService.getScriptProperties().getProperty("MAIL_TOKEN");
    if (!expected || data.token !== expected) throw new Error("Not authorised.");
    if (!data.to || !data.subject) throw new Error("Both 'to' and 'subject' are required.");
    var options = { to: data.to, subject: data.subject, body: data.body || "", name: data.name || "RelateDB" };
    if (data.htmlBody) options.htmlBody = data.htmlBody;
    if (data.replyTo) options.replyTo = data.replyTo;
    MailApp.sendEmail(options);
    return reply({ status: "success" });
  } catch (err) {
    return reply({ status: "error", message: err.message });
  }
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
```

Google limits how many people an account can email each day. When an email fails, the API log says `email could not be sent` with the reason. When email is not set up, the log says `Email is off` at the start. Settings are read only at the start, so restart the API after changing them.
