import { shellMessages } from './shellMessages';
import { boardMessages } from './boardMessages';
import { bookMessages } from './bookMessages';
import { resultMessages } from './resultMessages';

export type TranslationRow = readonly [string, string, string, string, string];
export type MessageCatalog = Record<string, TranslationRow>;
export const messageConflicts: string[] = [];
export const messages: MessageCatalog = {};
for (const catalog of [shellMessages, boardMessages, bookMessages, resultMessages]) {
  for (const [source, row] of Object.entries(catalog)) {
    if (messages[source] && JSON.stringify(messages[source]) !== JSON.stringify(row)) messageConflicts.push(source);
    else messages[source] = row;
  }
}
