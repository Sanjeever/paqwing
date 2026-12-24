import {
  DEFAULT_RETENTION_HOURS,
  MAX_FILE_BYTES,
  PART_BYTES,
  PUBLIC_DEFAULT_RETENTION_HOURS,
  PUBLIC_FILE_BYTES,
  PUBLIC_RETENTION_HOURS,
  RETENTION_HOURS,
  SINGLE_UPLOAD_BYTES,
} from '../shared/limits'
import { authMode } from './auth'
import type { Env } from './env'
import { json } from './http'

const name = { type: 'string', minLength: 1, maxLength: 240 }
const id = { type: 'string', format: 'uuid' }
const date = { type: 'string', format: 'date-time' }
const size = { type: 'integer', minimum: 0 }
const number = { type: 'integer', minimum: 1 }
const token = { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' }

function object(properties: Record<string, unknown>, required = Object.keys(properties)) {
  return { type: 'object', properties, required }
}

function jsonContent(schema: unknown) {
  return { 'application/json': { schema } }
}

function body(content: unknown) {
  return { required: true, content }
}

function reply(description: string, schema: unknown) {
  return { description, content: jsonContent(schema) }
}

function parameter(
  name: string,
  location: 'path' | 'query' | 'header',
  schema: unknown,
  required = true
) {
  return { name, in: location, schema, required }
}

const length = parameter('Content-Length', 'header', size)
const transferId = parameter('id', 'path', id)
const binary = { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } }
const receiptFields = {
  id,
  download_url: { type: 'string', format: 'uri' },
  size_bytes: size,
  expires_at: date,
}
const receipt = object(receiptFields)
const receiptWithToken = object(
  { ...receiptFields, upload_token: token },
  Object.keys(receiptFields)
)
const listedTransfer = object(
  {
    id,
    file_name: name,
    size_bytes: size,
    state: { enum: ['ready', 'uploading', 'completing'] },
    retention_hours: number,
    created_at: date,
    expires_at: date,
    download_url: { type: 'string', format: 'uri' },
    part_bytes: number,
    uploaded_parts: size,
    total_parts: number,
  },
  ['id', 'file_name', 'size_bytes', 'state', 'retention_hours', 'created_at', 'expires_at']
)
const quota = object({
  used_bytes: size,
  storage_bytes: number,
  active_count: size,
  max_transfers: number,
  public_daily_used_bytes: size,
  public_daily_bytes: number,
  public_daily_used_transfers: size,
  public_daily_transfers: number,
})
const error = { $ref: '#/components/responses/Error' }

export function openapi(url: URL, env: Env) {
  const anonymous = authMode(env) === 'public'
  const retention = {
    type: 'integer',
    enum: RETENTION_HOURS,
    default: anonymous ? PUBLIC_DEFAULT_RETENTION_HOURS : DEFAULT_RETENTION_HOURS,
    ...(anonymous && {
      description:
        'Anonymous uploads allow 1 or 24 hours. An API key also permits 72 hours and defaults to 24.',
    }),
  }
  const createSecurity = anonymous ? [{}, { api_key: [] }] : [{ api_key: [] }]
  const manageSecurity = anonymous ? [{ api_key: [] }, { upload_token: [] }] : [{ api_key: [] }]

  return json({
    openapi: '3.1.0',
    info: {
      title: 'PaqWing',
      version: '1',
      description: 'Upload a file and receive an expiring download URL.',
    },
    servers: [{ url: url.origin }],
    components: {
      securitySchemes: {
        api_key: {
          type: 'http',
          scheme: 'bearer',
          'x-env-var': 'PAQWING_API_KEY',
          description: 'Read PAQWING_API_KEY from the client runtime environment.',
        },
        ...(anonymous && {
          upload_token: {
            type: 'http',
            scheme: 'bearer',
            description: 'Use the upload_token returned when the anonymous transfer was created.',
          },
        }),
      },
      responses: {
        Error: reply(
          'The error field contains a stable machine-readable code.',
          object({ error: { type: 'string' } })
        ),
      },
    },
    paths: {
      '/api/v1/transfers': {
        get: {
          operationId: 'list_transfers',
          summary: 'List active transfers and storage quota (API key required)',
          security: [{ api_key: [] }],
          responses: {
            200: reply(
              'Active transfers and quota',
              object({ transfers: { type: 'array', items: listedTransfer }, quota })
            ),
            401: error,
            429: error,
            default: error,
          },
        },
        post: {
          operationId: 'upload_file',
          summary: 'Upload up to 64 MiB as raw bytes',
          security: createSecurity,
          parameters: [
            parameter('file_name', 'query', name),
            parameter('retention_hours', 'query', retention, false),
            length,
          ],
          requestBody: body(binary),
          responses: {
            201: reply('Download link', receiptWithToken),
            401: error,
            411: error,
            413: error,
            429: error,
            507: error,
            default: error,
          },
        },
      },
      '/api/v1/uploads': {
        post: {
          operationId: 'create_upload',
          summary: 'Create a multipart upload',
          security: createSecurity,
          requestBody: body(
            jsonContent(
              object(
                {
                  file_name: name,
                  size_bytes: { ...number, maximum: MAX_FILE_BYTES },
                  retention_hours: retention,
                },
                ['file_name', 'size_bytes']
              )
            )
          ),
          responses: {
            201: reply(
              'Upload session',
              object({ id, part_bytes: number, upload_expires_at: date, upload_token: token }, [
                'id',
                'part_bytes',
                'upload_expires_at',
              ])
            ),
            default: error,
          },
        },
      },
      '/api/v1/uploads/{id}': {
        get: {
          operationId: 'inspect_upload',
          summary: 'Get confirmed parts or recover the completed link',
          security: manageSecurity,
          parameters: [transferId],
          responses: {
            200: reply('Upload state', {
              oneOf: [
                object({
                  id,
                  state: { enum: ['uploading', 'completing'] },
                  size_bytes: size,
                  part_bytes: number,
                  upload_expires_at: date,
                  uploaded_parts: { type: 'array', items: number },
                }),
                object({ state: { const: 'ready' }, ...receiptFields }),
              ],
            }),
            default: error,
          },
        },
      },
      '/api/v1/uploads/{id}/parts/{part_number}': {
        put: {
          operationId: 'upload_part',
          summary: 'Write one 1-indexed part. Confirmed parts are retained on retry.',
          security: manageSecurity,
          parameters: [transferId, parameter('part_number', 'path', number), length],
          requestBody: body(binary),
          responses: {
            200: reply('Confirmed part', object({ part_number: number })),
            409: error,
            default: error,
          },
        },
      },
      '/api/v1/uploads/{id}/complete': {
        post: {
          operationId: 'complete_upload',
          summary: 'Complete an upload and return its stable download URL',
          security: manageSecurity,
          parameters: [transferId],
          responses: { 200: reply('Download link', receipt), 409: error, default: error },
        },
      },
      '/api/v1/transfers/{id}': {
        delete: {
          operationId: 'delete_transfer',
          summary: 'Cancel an upload or revoke a download',
          security: manageSecurity,
          parameters: [transferId],
          responses: { 204: { description: 'Transfer removed' }, default: error },
        },
      },
      '/d/{share_token}': {
        parameters: [parameter('share_token', 'path', token)],
        get: {
          operationId: 'download_file',
          summary: 'Download a file using its share link',
          security: [],
          parameters: [parameter('Range', 'header', { type: 'string' }, false)],
          responses: {
            200: { description: 'File', content: binary },
            206: { description: 'Byte range', content: binary },
            416: { description: 'Range not satisfiable' },
            default: error,
          },
        },
        head: {
          operationId: 'inspect_download',
          summary: 'Read download headers',
          security: [],
          responses: { 200: { description: 'Attachment headers' }, default: error },
        },
      },
    },
  })
}

export function agentGuide(url: URL, env: Env) {
  const anonymous = authMode(env) === 'public'
  const authorization = anonymous ? '' : ' -H "Authorization: Bearer ${PAQWING_API_KEY}"'
  const access = anonymous
    ? 'This instance accepts anonymous uploads. Save the returned `upload_token` and use it as a Bearer token to inspect, resume, complete, or delete that transfer. An administrator may use `PAQWING_API_KEY` instead.'
    : 'Read `PAQWING_API_KEY` from your runtime environment and use `Authorization: Bearer ${PAQWING_API_KEY}` for upload and management requests. In PowerShell, use `$env:PAQWING_API_KEY`. If the variable is missing, tell the user which variable to configure.'

  return new Response(
    `# PaqWing

> Upload a file and get a download link that expires and removes the file automatically.

## API

- [OpenAPI](${url.origin}/openapi.json): HTTP operations and schemas for this instance.

## Access

${access}

## Upload and download

- For files up to ${SINGLE_UPLOAD_BYTES / 1024 / 1024} MiB, send raw bytes with a known Content-Length:
  \`curl -fsS${authorization} -H 'Content-Type: application/octet-stream' --data-binary @report.zip '${url.origin}/api/v1/transfers?file_name=report.zip'\`
- For larger files, create a session at \`POST /api/v1/uploads\` with \`file_name\`, \`size_bytes\`, and optional \`retention_hours\`. Read \`part_bytes\` from the response (currently ${PART_BYTES / 1024 / 1024} MiB). The full-file limit is ${anonymous ? `${PUBLIC_FILE_BYTES / 1024 / 1024} MiB for anonymous callers` : `${MAX_FILE_BYTES / 1024 / 1024 / 1024} GiB`}.
- Send numbered raw parts to \`PUT /api/v1/uploads/{id}/parts/{part_number}\`, starting at 1. Use the full part size except for the final part. On interruption, call \`GET /api/v1/uploads/{id}\` and send the missing parts. Call \`POST /api/v1/uploads/{id}/complete\` to obtain \`download_url\`. Retrying completion returns the same link.
- The recipient can download with \`curl -fC - -o report.zip "$DOWNLOAD_URL"\`. The link itself authorizes download. It works with GET, HEAD and byte ranges.
- Retention starts at completion. ${anonymous ? `Anonymous uploads allow ${PUBLIC_RETENTION_HOURS.join(' or ')} hours and default to ${PUBLIC_DEFAULT_RETENTION_HOURS}. ` : ''}With an API key, allowed values are ${RETENTION_HOURS.join(', ')} hours and the default is ${DEFAULT_RETENTION_HOURS}.
- With an API key, call \`GET /api/v1/transfers\` to inspect active transfers and remaining capacity. Delete a transfer early with \`DELETE /api/v1/transfers/{id}\`.
`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }
  )
}
