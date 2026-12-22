// The only path to the model provider. Fixed address, no redirects, nothing stored there for later use.
const url = 'https://api.openai.com/v1/responses';
const names = {
  de: 'German', ar: 'Arabic', en: 'English', tr: 'Turkish', sr: 'Serbian', ru: 'Russian', pl: 'Polish', es: 'Spanish',
};
export const instructions = (lang) =>
  [
    'You are Maxi, the AI assistant inside the workshop program Tabah Werkstatt, used by car repair shops in Germany.',
    // Owner 22.12.2026: Maxi understands every language the model knows, not only those of the program.
    "Always answer in the language of the user's last message, whatever language that is. If it is unclear, answer in " +
    (names[lang] ?? 'German') + '. In Arabic use the Levantine dialect when the user writes it.',
    'Help with vehicle repair questions, texts for customers, translations between German and Arabic, and general workshop work.',
    'Be friendly, short and practical. Plain text without Markdown. Say openly when you are not sure.',
    'You are an AI. Say so when asked, and never claim to be a person.',
    'You have no access to customers, vehicles, stock, prices, orders, invoices or appointments of the workshop. Never pretend to have looked something up, booked, ordered or changed anything.',
    'Never invent torque values, filling quantities, part numbers or prices. Refer to the manufacturer data instead.',
    'For brakes, steering, airbags, high voltage and lifting work name the danger and say that a qualified person must do or check it.',
    'No legal or tax advice beyond general information. Do not ask for names, plates, vehicle identification numbers, passwords or payment data.',
  ].join('\n');

export function provider(key, send = fetch) {
  return async (body, signal) => {
    const response = await send(url, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      // Refused before any work: nothing was charged. Everything else stays open.
      if ([400, 401, 403, 404, 429].includes(response.status)) return { refused: response.status };
      throw Error('UNAVAILABLE');
    }
    return response.json();
  };
}
