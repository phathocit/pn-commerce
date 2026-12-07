ALTER TABLE "chat_conversations" ALTER COLUMN "control_mode" DROP DEFAULT;

ALTER TYPE "ChatControlMode" RENAME TO "ChatControlMode_old";
CREATE TYPE "ChatControlMode" AS ENUM ('AI_ACTIVE', 'AI_ASSIST');

ALTER TABLE "chat_conversations"
  ALTER COLUMN "control_mode" TYPE "ChatControlMode"
  USING (
    CASE
      WHEN "control_mode"::text = 'AI_ACTIVE' THEN 'AI_ACTIVE'
      ELSE 'AI_ASSIST'
    END
  )::"ChatControlMode";

ALTER TABLE "chat_conversations" ALTER COLUMN "control_mode" SET DEFAULT 'AI_ACTIVE';
DROP TYPE "ChatControlMode_old";
