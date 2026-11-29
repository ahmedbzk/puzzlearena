-- Human-readable views for phpMyAdmin. Re-created on every server start.
-- Times are converted from UTC to Turkey time (UTC+3).
-- Statements are separated by a line containing only "-- ;;".

CREATE OR REPLACE VIEW v_mac_ozet AS
SELECT
  m.id                                                        AS mac_no,
  CASE m.game_type WHEN 'jigsaw' THEN 'Puzzle' WHEN 'sudoku' THEN 'Sudoku' WHEN 'memory' THEN 'Hafıza' ELSE m.game_type END AS oyun,
  IF(m.ranked, 'Dereceli', 'Derecesiz')                       AS tur,
  m.piece_count                                               AS parca,
  m.picture                                                   AS resim,
  DATE_FORMAT(CONVERT_TZ(COALESCE(m.started_at, m.created_at), '+00:00', '+03:00'), '%d.%m.%Y %H:%i:%s') AS baslangic_tr,
  DATE_FORMAT(CONVERT_TZ(COALESCE(m.ended_at, m.created_at), '+00:00', '+03:00'), '%d.%m.%Y %H:%i:%s')   AS bitis_tr,
  SEC_TO_TIME(m.duration_ms DIV 1000)                         AS kazanan_suresi,
  m.winner_name                                               AS kazanan,
  m.player_count                                              AS oyuncu_sayisi,
  (SELECT GROUP_CONCAT(
            CONCAT(mp.placement, '. ', mp.name, IF(mp.is_bot, ' (bot)', ''), ' - ',
                   IFNULL(SEC_TO_TIME(mp.finish_time_ms DIV 1000), CONCAT('%', ROUND(mp.progress / 10), ' bitirmedi')),
                   IF(mp.rating_change IS NULL, '', CONCAT(' [lig ', IF(mp.rating_change >= 0, '+', ''), mp.rating_change, ']')))
            ORDER BY mp.placement SEPARATOR ' | ')
     FROM match_players mp WHERE mp.match_id = m.id)          AS siralama
FROM matches m
ORDER BY m.id DESC;
-- ;;
CREATE OR REPLACE VIEW v_oyuncu_ozet AS
SELECT
  u.id                                                        AS kullanici_no,
  u.username                                                  AS kullanici_adi,
  u.avatar,
  u.xp,
  u.coins                                                     AS altin,
  IFNULL((SELECT r.rating FROM user_ratings r WHERE r.user_id = u.id AND r.game_type = 'jigsaw'), 1000) AS puzzle_lig,
  IFNULL((SELECT r.rating FROM user_ratings r WHERE r.user_id = u.id AND r.game_type = 'sudoku'), 1000) AS sudoku_lig,
  IFNULL((SELECT r.rating FROM user_ratings r WHERE r.user_id = u.id AND r.game_type = 'memory'), 1000) AS hafiza_lig,
  (SELECT COUNT(*) FROM match_players mp WHERE mp.user_id = u.id)                                   AS toplam_mac,
  (SELECT COUNT(*) FROM match_players mp WHERE mp.user_id = u.id AND mp.placement = 1)              AS galibiyet,
  (SELECT COUNT(*) FROM match_players mp JOIN matches m ON m.id = mp.match_id
     WHERE mp.user_id = u.id AND m.ranked = 1)                                                      AS dereceli_mac,
  (SELECT COUNT(*) FROM match_players mp JOIN matches m ON m.id = mp.match_id
     WHERE mp.user_id = u.id AND m.ranked = 0)                                                      AS derecesiz_mac,
  (SELECT IFNULL(SUM(p.price_cents), 0) / 100 FROM purchases p
     WHERE p.user_id = u.id AND p.status = 'completed')                                             AS harcama_usd,
  (SELECT IFNULL(SUM(t.amount), 0) FROM coin_transactions t
     WHERE t.user_id = u.id AND t.amount > 0 AND t.reason <> 'opening_balance')                     AS kazanilan_altin,
  (SELECT IFNULL(-SUM(t.amount), 0) FROM coin_transactions t
     WHERE t.user_id = u.id AND t.amount < 0)                                                       AS harcanan_altin,
  DATE_FORMAT(CONVERT_TZ(u.created_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i')                       AS kayit_tarihi_tr,
  DATE_FORMAT(CONVERT_TZ(u.last_login_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i')                    AS son_giris_tr
FROM users u
ORDER BY u.id;
-- ;;
CREATE OR REPLACE VIEW v_lig_ozet AS
SELECT
  CASE r.game_type WHEN 'jigsaw' THEN 'Puzzle' WHEN 'sudoku' THEN 'Sudoku' WHEN 'memory' THEN 'Hafıza' ELSE r.game_type END AS oyun,
  u.username                                                  AS kullanici_adi,
  r.rating                                                    AS lig_puani,
  r.peak_rating                                               AS en_yuksek,
  CASE WHEN r.rating >= 1600 THEN 'Elmas' WHEN r.rating >= 1400 THEN 'Platin' WHEN r.rating >= 1250 THEN 'Altın'
       WHEN r.rating >= 1100 THEN 'Gümüş' ELSE 'Bronz' END    AS lig,
  DATE_FORMAT(CONVERT_TZ(r.updated_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i') AS guncelleme_tr
FROM user_ratings r
JOIN users u ON u.id = r.user_id
ORDER BY r.game_type, r.rating DESC;
-- ;;
CREATE OR REPLACE VIEW v_satin_alma AS
SELECT
  p.id                                                        AS siparis_no,
  u.username                                                  AS kullanici_adi,
  p.package_id                                                AS paket,
  p.coins                                                     AS altin,
  CONCAT(FORMAT(p.price_cents / 100, 2), ' ', p.currency)     AS tutar,
  p.provider                                                  AS odeme_yolu,
  p.status                                                    AS durum,
  DATE_FORMAT(CONVERT_TZ(p.created_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i:%s') AS tarih_tr
FROM purchases p
JOIN users u ON u.id = p.user_id
ORDER BY p.created_at DESC;
-- ;;
CREATE OR REPLACE VIEW v_altin_hareketleri AS
SELECT
  t.id                                                        AS islem_no,
  u.username                                                  AS kullanici_adi,
  CASE t.reason
    WHEN 'signup' THEN 'Kayıt hediyesi'
    WHEN 'match' THEN 'Maç ödülü'
    WHEN 'daily' THEN 'Günlük ödül'
    WHEN 'quest' THEN 'Görev ödülü'
    WHEN 'coin_purchase' THEN 'Altın satın alma'
    WHEN 'item_purchase' THEN 'Marketten eşya'
    WHEN 'opening_balance' THEN 'Açılış bakiyesi'
    ELSE t.reason END                                         AS islem,
  t.amount                                                    AS miktar,
  t.balance_after                                             AS bakiye,
  t.note                                                      AS aciklama,
  t.ref_id                                                    AS ilgili_kayit,
  DATE_FORMAT(CONVERT_TZ(t.created_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i:%s') AS tarih_tr
FROM coin_transactions t
JOIN users u ON u.id = t.user_id
ORDER BY t.id DESC;
-- ;;
CREATE OR REPLACE VIEW v_ayarlar AS
SELECT
  u.username                                                  AS kullanici_adi,
  IFNULL(s.master_volume, 80)                                 AS ana_ses,
  IFNULL(s.sfx_volume, 80)                                    AS oyun_sesleri,
  IFNULL(s.ui_volume, 60)                                     AS arayuz_sesleri,
  IF(IFNULL(s.muted, 0), 'Kapalı', 'Açık')                    AS ses,
  IF(IFNULL(s.language, 'tr') = 'en', 'English', 'Türkçe')     AS oyun_dili,
  DATE_FORMAT(CONVERT_TZ(s.updated_at, '+00:00', '+03:00'), '%d.%m.%Y %H:%i') AS guncelleme_tr
FROM users u
LEFT JOIN user_settings s ON s.user_id = u.id
ORDER BY u.id;
