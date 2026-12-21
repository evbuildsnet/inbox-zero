import type { Account, Action, Message } from '../shared'

// Entirely synthetic inbox for demos and recordings. No real people, companies or mail.
const accounts = [
  { id: 'icloud', name: 'iCloud', email: 'maya@icloud.example' },
  { id: 'studio', name: 'Fernhill Studio', email: 'maya@fernhill.example' },
] satisfies Omit<Account, 'total'>[]

type Seed = [
  accountId: (typeof accounts)[number]['id'],
  minutesAgo: number,
  sender: string,
  subject: string,
  flags: '' | 'u' | 'f' | 'uf', // u = unread, f = flagged
  body: string,
]

const seeds: Seed[] = [
  [
    'studio',
    6,
    'Priya Raman <priya@fernhill.example>',
    'Launch checklist: sign-off needed by 5 pm today',
    'uf',
    `Hi Maya,

Could you sign off on the Atlas 2.0 launch checklist by 5 pm today?

Three items are still open:
  • Final hero image for the landing page
  • Release notes, second paragraph
  • Support macro for the new export flow

Everything else is green. If 5 pm is too tight, tell me and I'll move the freeze.

Priya`,
  ],
  [
    'studio',
    22,
    'Jonas Weber <jonas@fernhill.example>',
    'Design review: onboarding v3',
    'u',
    `Hi Maya,

Can you approve the onboarding v3 flow by Thursday noon so we can hand it to engineering?

What changed since v2:
  • Four screens instead of seven
  • The permission prompt now comes after the first import
  • Empty states have real illustrations

The prototype is in the shared review folder. Ten minutes should be enough.

Thanks,
Jonas`,
  ],
  [
    'icloud',
    48,
    'Larkspur Coffee Roasters <orders@larkspurcoffee.example>',
    'Your receipt for order #4827',
    '',
    `Thanks for your order, Maya.

  1 × Ethiopia Guji, 340 g       $19.00
  1 × House Espresso, 340 g      $17.00
  Shipping                        $4.50

  Total                          $40.50

Your beans are roasted on Tuesday and ship the next morning.`,
  ],
  [
    'studio',
    95,
    'Amara Okafor <amara@fernhill.example>',
    'Pricing page copy, two options',
    'u',
    `Maya,

Two directions for the pricing headline. Which one do you prefer?

A. "Simple pricing for teams that ship."
B. "Pay for the seats you use. Nothing else."

I lean B. It answers the question people actually ask on calls.

Amara`,
  ],
  [
    'icloud',
    130,
    'The Kerning Weekly <hello@kerningweekly.example>',
    'Issue 212: Type that survives small screens',
    'u',
    `THE KERNING WEEKLY · Issue 212

This week: why optical sizes matter more on a watch than on a billboard.

  1. Type that survives small screens
  2. A field guide to variable font axes
  3. Reader question: when is 11 pt too small?

Read time: 6 minutes.`,
  ],
  [
    'icloud',
    185,
    'Halcyon Rail <tickets@halcyonrail.example>',
    'Your tickets to Lisbon, 14 January',
    'f',
    `Your booking is confirmed.

  Porto Campanhã → Lisboa Oriente
  14 January · 09:52 → 12:46
  Coach 4, seat 31 (window)

Show the attached code at the gate. Changes are free up to one hour before departure.`,
  ],
  [
    'studio',
    240,
    'Tomás Reyes <tomas@fernhill.example>',
    'Deadline moved: press kit due tomorrow 10 am',
    'u',
    `Maya,

The embargo moved up, so the press kit is now due tomorrow at 10 am instead of Friday.

I still need from you:
  • Two product screenshots in light mode
  • A one-line quote for the announcement

Send whatever you have tonight and I'll assemble the rest.

Tomás`,
  ],
  [
    'studio',
    300,
    'Atlas Launch Team <launch@fernhill.example>',
    'Atlas 2.0: go/no-go on Thursday 9:30',
    '',
    `Team,

The go/no-go for Atlas 2.0 is Thursday at 9:30 in the main room.

Status as of this morning:
  • Engineering: ready, two minor bugs open
  • Design: ready pending checklist sign-off
  • Support: training done

Please add blockers to the launch doc before Wednesday evening.`,
  ],
  [
    'icloud',
    420,
    'Nora Lindqvist <nora@lindqvist.example>',
    'Dinner on Saturday?',
    'u',
    `Hey,

Are you free Saturday evening? Elias found a tiny Georgian place near the canal and wants to try it.

We were thinking 7:30. I can book for four if you bring someone.

Nora`,
  ],
  [
    'icloud',
    540,
    'Brightline Energy <billing@brightline.example>',
    'Your December statement is ready',
    '',
    `Your statement for December is ready.

  Usage          312 kWh
  Amount due     $64.18
  Due date       January 5

You're on autopay, so there's nothing to do.`,
  ],
  [
    'studio',
    1440,
    'Field Notes on Product <notes@fieldnotes.example>',
    'Why small teams ship faster',
    'u',
    `FIELD NOTES ON PRODUCT

Small teams don't ship faster because they work harder. They ship faster because fewer people need to agree.

In this issue:
  • The cost of one extra reviewer
  • A launch checklist that fits on a card
  • What we cut from our last release, and why

Read time: 5 minutes.`,
  ],
  [
    'studio',
    1620,
    'Sofia Marchetti <sofia@juniperandco.example>',
    'Contract renewal: signature needed by Friday',
    'uf',
    `Hi Maya,

Our retainer ends this month. Could you sign the renewal by Friday so January work isn't interrupted?

The terms are unchanged apart from the two extra review rounds we discussed.

Happy to jump on a call if anything looks off.

Warmly,
Sofia`,
  ],
  [
    'icloud',
    1920,
    'Paperleaf Books <orders@paperleaf.example>',
    'Your order has shipped (2 items)',
    '',
    `Good news: your order is on its way.

  • The Shape of a Page
  • Notes on Quiet Interfaces

Estimated delivery: Wednesday. A signature isn't required.`,
  ],
  [
    'studio',
    2880,
    'Devon Clarke <devon@fernhill.example>',
    "Notes from Tuesday's design critique",
    '',
    `Notes from Tuesday, for the record:

  • Navigation: keep the sidebar, drop the second level
  • Color: the green fails contrast on small labels
  • Motion: the list transition feels right at 180 ms

Next critique is in two weeks. Jonas is presenting onboarding.

Devon`,
  ],
  [
    'icloud',
    3180,
    'Cedar Street Dental <frontdesk@cedarstreetdental.example>',
    'Reminder: appointment Monday at 8:40',
    '',
    `This is a reminder of your appointment.

  Monday at 8:40 am
  Cleaning and check-up, 45 minutes

Reply to this message or call the front desk if you need to reschedule.`,
  ],
  [
    'icloud',
    4320,
    'Quiet Hours <letters@quiethours.example>',
    'Five slow reads for the weekend',
    '',
    `QUIET HOURS

Five pieces worth an unhurried hour:

  1. A lighthouse keeper's last logbook
  2. How a town rebuilt its library
  3. The case for walking the long way
  4. Letters between two cartographers
  5. Bread, patiently

See you next Sunday.`,
  ],
]

const unavailable = () => new Error('Unavailable in sample mode')

export function sampleInbox() {
  const now = Date.now()
  let inbox = seeds.map(([accountId, minutesAgo, sender, subject, flags, body], index) => ({
    id: index + 1,
    accountId,
    subject,
    sender,
    date: now - minutesAgo * 60_000,
    read: !flags.includes('u'),
    flagged: flags.includes('f'),
    body,
  }))
  const find = (message: Message) => {
    const found = inbox.find((m) => m.id === message.id && m.accountId === message.accountId)
    if (!found) throw new Error('Message is no longer in the inbox')
    return found
  }
  return {
    async list(limit: number): Promise<{ accounts: Account[]; messages: Message[]; errors: string[] }> {
      return {
        accounts: accounts.map((account) => ({
          ...account,
          total: inbox.filter((m) => m.accountId === account.id).length,
        })),
        messages: inbox.slice(0, limit).map(({ body, ...message }) => message),
        errors: [],
      }
    },
    async body(message: Message): Promise<string> {
      return find(message).body
    },
    async act(message: Message, action: Action): Promise<void> {
      const found = find(message)
      switch (action) {
        case 'archive':
          inbox = inbox.filter((m) => m !== found)
          break
        case 'read':
          found.read = true
          break
        case 'unread':
          found.read = false
          break
        case 'flag':
          found.flagged = true
          break
        case 'unflag':
          found.flagged = false
          break
        case 'reply':
        case 'open':
          throw unavailable()
      }
    },
    async compose(_account?: Account): Promise<void> {
      throw unavailable()
    },
  }
}
