import { createInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Locale } from '../shared/locale'

export const resources = {
  en: {
    translation: {
      brand: 'PaqWing',
      publicMode: 'Public',
      switchLanguage: 'Switch to Simplified Chinese',
      theme: 'Theme',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      signOut: 'Sign out',
      loading: 'Connecting…',

      setupHeading: 'Connect Cloudflare',
      setupGuide:
        'Generate an API key below, add it as a Secret named PAQWING_API_KEY in Worker Settings → Variables and Secrets, deploy, then verify.',
      setupHint:
        'Store a copy offline. To allow anonymous uploads instead, set PAQWING_AUTH_MODE to public.',
      setupGenerate: 'Generate key',
      setupCheck: 'Check configuration',
      setupStillMissing:
        'PAQWING_API_KEY is not active yet. Save the Secret, deploy, and check again.',
      setupReady: 'Configuration detected. Signing in…',
      setupKeyLabel: 'PAQWING_API_KEY',
      showKey: 'Show key',
      hideKey: 'Hide key',

      unlockHeading: 'Unlock uploads',
      unlockHint: 'Enter the API key configured on this Worker.',
      apiKeyLabel: 'API key',
      unlockAction: 'Unlock',
      unlocking: 'Verifying…',

      dropPrompt: 'Drop, paste, or choose a file',
      dropOverlayTitle: 'Drop file to stage upload',
      dropOverlayHint: 'Up to {{limit}}',
      chooseFile: 'Choose file',
      changeFile: 'Change',
      clearFile: 'Remove file',
      limitNote: 'Up to {{limit}}',
      retentionLabel: 'Expires after',
      retentionOption_1: '1 hour',
      retentionOption_24: '24 hours',
      retentionOption_72: '72 hours',
      uploadAction: 'Upload',
      uploadingStatus: 'Uploading',
      completingStatus: 'Finalizing…',
      pausedStatus: 'Paused',
      progressLabel: 'Upload progress',
      partsProgress: 'Part {{done}} of {{total}}',
      etaRemaining: '{{time}} left',
      pauseAction: 'Pause',
      resumeAction: 'Resume',
      retryAction: 'Retry',
      cancelAction: 'Cancel',

      readyHeading: 'Link ready',
      expiresLabel: 'Expires {{time}}',
      remainingTime: '{{time}} left',
      linkLabel: 'Download link',
      copyAction: 'Copy',
      copyLink: 'Copy link',
      copyCurl: 'Copy curl',
      copied: 'Copied',
      copyFailed: 'Copy failed. Select the link manually.',
      downloadAction: 'Download',
      revokeAction: 'Revoke',
      revokedStatus: 'Link revoked.',
      anotherAction: 'Send another',

      activeHeading: 'Active transfers',
      sessionHeading: 'Recent in this tab',
      emptyTransfers: 'No active transfers.',
      quotaSummary: '{{used}} / {{total}}',
      quotaCount: '{{count}} active',
      stateReady: 'Ready',
      stateUploading: 'Uploading · {{done}}/{{total}} parts',
      stateCompleting: 'Finalizing',
      resumeRowAction: 'Resume',
      resumeMismatch: 'Select {{name}} ({{size}}) to resume this upload.',
      refreshTransfers: 'Refresh',

      agentGuide: 'Agent guide',
      openApi: 'OpenAPI',
      agentQuickTitle: 'CLI & Agent',
      agentQuickHint:
        'Point an agent to /llms.txt or /openapi.json with PAQWING_API_KEY in its environment.',

      errors: {
        unauthorized: 'Invalid API key or expired session.',
        key_required: 'Set PAQWING_API_KEY on the Worker to enable uploads.',
        invalid_configuration: 'Invalid PAQWING_AUTH_MODE value on this Worker.',
        quota_exceeded: 'Transfer quota is full. Wait for older links to expire or revoke one.',
        rate_limited: 'Too many requests. Try again in a minute.',
        file_too_large: 'File exceeds this instance limit ({{limit}}).',
        invalid_filename: 'Choose a file with a valid name.',
        invalid_size: 'File size could not be verified.',
        upload_busy: 'Previous upload request is still finishing. Try again shortly.',
        network_error: 'Connection dropped. Resume to continue from confirmed parts.',
        not_found: 'This upload or download link has expired or was removed.',
        unknown: 'Request failed. Try again.',
        copy_failed: 'Clipboard unavailable. Select and copy the link manually.',
      },
    },
  },
  'zh-CN': {
    translation: {
      brand: 'PaqWing',
      publicMode: '公开',
      switchLanguage: 'Switch to English',
      theme: '主题',
      themeSystem: '跟随系统',
      themeLight: '浅色',
      themeDark: '深色',
      signOut: '退出登录',
      loading: '连接中…',

      setupHeading: '连接 Cloudflare',
      setupGuide:
        '点击下方生成密钥，在 Worker 的「设置 → 变量和机密」添加名为 PAQWING_API_KEY 的 Secret 并部署，随后回来检查配置。',
      setupHint: '请离线保存密钥。若希望开放匿名上传，可将 PAQWING_AUTH_MODE 变量设为 public。',
      setupGenerate: '生成密钥',
      setupCheck: '检查配置',
      setupStillMissing: '尚未检测到 PAQWING_API_KEY。保存 Secret 并部署后重试。',
      setupReady: '配置已生效，正在登录…',
      setupKeyLabel: 'PAQWING_API_KEY',
      showKey: '显示密钥',
      hideKey: '隐藏密钥',

      unlockHeading: '解锁上传',
      unlockHint: '输入当前 Worker 配置的 API 密钥。',
      apiKeyLabel: 'API 密钥',
      unlockAction: '解锁',
      unlocking: '验证中…',

      dropPrompt: '拖入、粘贴或选择文件',
      dropOverlayTitle: '松开鼠标以准备上传',
      dropOverlayHint: '单文件上限 {{limit}}',
      chooseFile: '选择文件',
      changeFile: '更换',
      clearFile: '移除文件',
      limitNote: '上限 {{limit}}',
      retentionLabel: '有效期',
      retentionOption_1: '1 小时',
      retentionOption_24: '24 小时',
      retentionOption_72: '72 小时',
      uploadAction: '上传',
      uploadingStatus: '上传中',
      completingStatus: '合并分片…',
      pausedStatus: '已暂停',
      progressLabel: '上传进度',
      partsProgress: '第 {{done}} / {{total}} 片',
      etaRemaining: '约剩 {{time}}',
      pauseAction: '暂停',
      resumeAction: '继续',
      retryAction: '重试',
      cancelAction: '取消',

      readyHeading: '链接已就绪',
      expiresLabel: '{{time}} 到期',
      remainingTime: '剩余 {{time}}',
      linkLabel: '下载链接',
      copyAction: '复制',
      copyLink: '复制链接',
      copyCurl: '复制 curl',
      copied: '已复制',
      copyFailed: '无法写入剪贴板，请手动选中复制。',
      downloadAction: '下载',
      revokeAction: '撤销',
      revokedStatus: '链接已撤销。',
      anotherAction: '继续发送',

      activeHeading: '活跃传输',
      sessionHeading: '当前标签页记录',
      emptyTransfers: '暂无活跃传输。',
      quotaSummary: '{{used}} / {{total}}',
      quotaCount: '{{count}} 个活跃',
      stateReady: '可下载',
      stateUploading: '上传中 · {{done}}/{{total}} 片',
      stateCompleting: '合并中',
      resumeRowAction: '续传',
      resumeMismatch: '请选择原文件 {{name}}（{{size}}）以继续上传。',
      refreshTransfers: '刷新',

      agentGuide: 'Agent 指南',
      openApi: 'OpenAPI',
      agentQuickTitle: 'CLI 与 Agent',
      agentQuickHint:
        '将 /llms.txt 或 /openapi.json 提供给 Agent，并在运行环境中配置 PAQWING_API_KEY。',

      errors: {
        unauthorized: '密钥无效或登录已过期。',
        key_required: '在 Worker 中配置 PAQWING_API_KEY 后即可上传。',
        invalid_configuration: 'Worker 的 PAQWING_AUTH_MODE 配置无效。',
        quota_exceeded: '传输容量已满。请等待旧链接过期或先撤销部分传输。',
        rate_limited: '请求过于频繁，请一分钟后再试。',
        file_too_large: '文件超过当前实例上限（{{limit}}）。',
        invalid_filename: '请选择文件名有效的文件。',
        invalid_size: '无法确认文件大小。',
        upload_busy: '上一次上传请求仍在处理，请稍后重试。',
        network_error: '连接中断，可继续上传缺失分片。',
        not_found: '该上传或下载链接已过期，或已被撤销。',
        unknown: '请求失败，请重试。',
        copy_failed: '无法访问剪贴板，请手动选中链接复制。',
      },
    },
  },
} as const

export const i18n = createInstance()

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
  resources,
})

export function errorKey(code: string) {
  const known = resources.en.translation.errors
  return Object.hasOwn(known, code) ? `errors.${code}` : 'errors.unknown'
}

export function normalizeLocale(value: string | null | undefined): Locale {
  return value === 'zh-CN' || value?.startsWith('zh') ? 'zh-CN' : 'en'
}
