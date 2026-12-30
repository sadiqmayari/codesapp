-- Growth > Creatives library: the public videos of connected YouTube channels join the library.
-- They belong to the workspace, not to one ad account (account_id 0); page_id = youtube_channels.id.
INSERT IGNORE INTO `growth_posts`
  (`company_id`, `account_id`, `source`, `page_id`, `ig_user_id`, `ig_username`, `external_id`, `kind`, `caption`, `permalink`, `thumb_url`, `posted_at`, `likes`, `comments`, `reach`)
SELECT v.`company_id`, 0, 'youtube', CAST(c.`id` AS CHAR), '', LEFT(c.`title`, 128), v.`video_id`, 'video', v.`title`,
       CONCAT('https://www.youtube.com/watch?v=', v.`video_id`), v.`thumb_url`, v.`published_at`, v.`likes`, v.`comments`, LEAST(v.`views`, 2147483647)
  FROM `youtube_videos` v
  JOIN `youtube_channels` c ON c.`id` = v.`channel_id` AND c.`status` = 'active'
 WHERE v.`privacy` = 'public' AND v.`published_at` IS NOT NULL;
