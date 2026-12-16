// Set the same PATHWAYS_MAIL_SECRET in Script Properties and the Pathways server.
function doPost(e) {
  const reply = ok => ContentService.createTextOutput(JSON.stringify({ok})).setMimeType(ContentService.MimeType.JSON);
  try {
    const key = PropertiesService.getScriptProperties().getProperty('PATHWAYS_MAIL_SECRET');
    if (!key || key.length < 40 || e.postData.contents.length > 6000) return reply(false);
    const request = JSON.parse(e.postData.contents);
    const signature = Utilities.base64Encode(Utilities.computeHmacSha256Signature(request.payload, key));
    if (signature !== request.signature) return reply(false);
    const mail = JSON.parse(request.payload);
    if (!Number.isFinite(mail.at) || Math.abs(Date.now() - mail.at) > 120000) return reply(false);
    MailApp.sendEmail({to:mail.to, subject:mail.subject, body:mail.text, name:'Pathways'});
    return reply(true);
  } catch (_) {
    return reply(false);
  }
}
