import { createFileRoute } from '@tanstack/react-router'
import { TransferPage } from '../client/transfer-page'

export const Route = createFileRoute('/')({
  component: TransferPage,
})
