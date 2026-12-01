-- 雀士绑定：一对一 → 多对多
-- 1) 新建 PlayerBinding 关联表
CREATE TABLE "PlayerBinding" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerBinding_pkey" PRIMARY KEY ("id")
);

-- 2) 迁移现有绑定（bound_user_id 非空 → 一条绑定记录）
INSERT INTO "PlayerBinding" ("id", "player_id", "user_id")
SELECT md5("id" || ':' || "bound_user_id"), "id", "bound_user_id"
FROM "Player"
WHERE "bound_user_id" IS NOT NULL;

-- 3) 删除旧的一对一列（CASCADE 顺带删掉依赖它的外键约束）
ALTER TABLE "Player" DROP COLUMN "bound_user_id" CASCADE;

-- 4) 唯一约束 + 索引
CREATE UNIQUE INDEX "PlayerBinding_player_id_user_id_key" ON "PlayerBinding"("player_id", "user_id");
CREATE INDEX "PlayerBinding_user_id_idx" ON "PlayerBinding"("user_id");

-- 5) 外键
ALTER TABLE "PlayerBinding" ADD CONSTRAINT "PlayerBinding_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlayerBinding" ADD CONSTRAINT "PlayerBinding_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
