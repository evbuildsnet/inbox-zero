export type Account = { id: string; name: string; email: string; total: number }
export type Message = {
  id: number
  accountId: string
  subject: string
  sender: string
  date: number
  read: boolean
  flagged: boolean
}
export type Action = 'archive' | 'read' | 'unread' | 'flag' | 'unflag' | 'reply' | 'open'
export type Decision = {
  category: 'People' | 'Updates' | 'Newsletters' | 'Receipts'
  priority: 'high' | 'normal' | 'low'
  reason: string
  source: 'rules' | 'codex'
}
export type Row = Message & { decision: Decision }
export type Snapshot = { accounts: Account[]; messages: Row[]; errors: string[]; demo: boolean }
export type Ref = Pick<Message, 'accountId' | 'id'>
export type Bridge = {
  list(limit: number): Promise<Snapshot>
  warm(refs: Ref[]): Promise<{ ref: Ref; text: string }[]>
  body(ref: Ref): Promise<string>
  act(ref: Ref, action: Action): Promise<void>
  compose(accountId?: string): Promise<void>
  prioritize(refs: Ref[]): Promise<Row[]>
  settings(): Promise<void>
}
declare global {
  interface Window {
    mail: Bridge
  }
}
export const keyOf = (m: Ref) => m.accountId + '/' + m.id
