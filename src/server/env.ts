export interface Env {
  /** 临时传输状态和额度数据库。 */
  DB: D1Database
  /** 存放文件及待完成分片的私有桶。 */
  FILES: R2Bucket
  /** 每个边缘节点的请求速率限制。 */
  REQUEST_LIMIT: RateLimit
  /** 上传鉴权模式，缺省为密钥模式。 */
  PAQWING_AUTH_MODE?: string
  /** 上传及管理密钥。 */
  PAQWING_API_KEY?: string
}
