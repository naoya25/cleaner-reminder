function main(): void {
  // const today = new Date(2026, 3, 14); // デバッグ用
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dayOfWeek = today.getDay(); // 0:日, 1:月, ... 5:金, 6:土

  // 土日はリマインドしない
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    Logger.log("土日のためリマインドは送信しません");
    return;
  }

  const targetDate = new Date(today);

  // 金曜なら次の月曜、その他は翌日
  if (dayOfWeek === 5) {
    targetDate.setDate(targetDate.getDate() + 3);
  } else {
    targetDate.setDate(targetDate.getDate() + 1);
  }

  targetDate.setHours(0, 0, 0, 0);

  const sheet =
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("掃除当番");
  if (!sheet) {
    throw new Error("シート「掃除当番」が見つかりません");
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 3) {
    Logger.log("データがありません");
    return;
  }

  // A2:D から 名前 -> Slack User ID の辞書を作る
  const memberValues = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const nameToSlackIdMap: Record<string, string> = {};

  memberValues.forEach((row) => {
    const name = String(row[0] ?? "")
      .replace(/\s+/g, " ")
      .trim(); // A列
    const slackId = String(row[3] ?? "").trim(); // D列

    if (name && slackId) {
      nameToSlackIdMap[name] = slackId;
    }
  });

  // F3:M を取得
  const values = sheet.getRange(3, 6, lastRow - 2, 8).getValues();
  const displayValues = sheet.getRange(3, 6, lastRow - 2, 8).getDisplayValues();

  const tz = Session.getScriptTimeZone();
  const targetDateStr = Utilities.formatDate(targetDate, tz, "yyyy/MM/dd");

  let found = false;

  const toMention = (name: unknown): string => {
    const normalizedName = String(name ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const slackId = nameToSlackIdMap[normalizedName];
    return slackId ? `<@${slackId}>` : normalizedName;
  };

  values.forEach((row, index) => {
    const rawDate = row[0];
    const displayDate = displayValues[index][0];
    let rowDateStr = "";

    if (rawDate instanceof Date) {
      rowDateStr = Utilities.formatDate(rawDate, tz, "yyyy/MM/dd");
    } else if (displayDate) {
      rowDateStr = displayDate.replace(/\./g, "/").replace(/-/g, "/").trim();
    }

    if (rowDateStr !== targetDateStr) return;

    found = true;

    const oakMentions = [row[2], row[3], row[4]]
      .filter((n) => n != null && n !== "")
      .map(toMention);
    const nichidochiMentions = [row[5], row[6], row[7]]
      .filter((n) => n != null && n !== "")
      .map(toMention);

    if (oakMentions.length === 0 && nichidochiMentions.length === 0) return;

    const postMsg =
      `${rowDateStr} のリマインドです！\n` +
      `オーク当番: ${oakMentions.join("、")}\n` +
      `日土地当番: ${nichidochiMentions.join("、")}`;

    Logger.log(postMsg);
    postToSlack(postMsg);
  });

  if (!found) {
    Logger.log("対象日の掃除当番データは見つかりませんでした");
  }
}

function postToSlack(text: string): void {
  const token =
    PropertiesService.getScriptProperties().getProperty("SLACK_TOKEN");
  if (!token) throw new Error("SLACK_TOKEN が未設定です");

  const sheet =
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("掃除当番");
  if (!sheet) throw new Error("シート「掃除当番」が見つかりません");

  const channel = String(sheet.getRange("B1").getValue());
  if (!channel) throw new Error("B1 に Channel ID がありません");

  const response = UrlFetchApp.fetch("https://slack.com/api/chat.postMessage", {
    method: "post",
    contentType: "application/json; charset=utf-8",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    payload: JSON.stringify({ channel, text }),
    muteHttpExceptions: true,
  });

  const result = JSON.parse(response.getContentText()) as { ok: boolean };
  if (!result.ok) {
    throw new Error(response.getContentText());
  }
}
