CREATE DATABASE IF NOT EXISTS gamepulse
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gamepulse;

CREATE TABLE IF NOT EXISTS platforms (
  platform_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  PRIMARY KEY (platform_id),
  UNIQUE KEY uq_platforms_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS genres (
  genre_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  PRIMARY KEY (genre_id),
  UNIQUE KEY uq_genres_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS publishers (
  publisher_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  PRIMARY KEY (publisher_id),
  UNIQUE KEY uq_publishers_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS games (
  game_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  release_year SMALLINT UNSIGNED NULL,
  platform_id SMALLINT UNSIGNED NOT NULL,
  genre_id SMALLINT UNSIGNED NULL,
  publisher_id INT UNSIGNED NULL,
  PRIMARY KEY (game_id),
  KEY idx_games_name (name),
  KEY idx_games_release_year (release_year),
  KEY idx_games_platform_id (platform_id),
  KEY idx_games_genre_id (genre_id),
  KEY idx_games_publisher_id (publisher_id),
  CONSTRAINT fk_games_platform
    FOREIGN KEY (platform_id) REFERENCES platforms (platform_id),
  CONSTRAINT fk_games_genre
    FOREIGN KEY (genre_id) REFERENCES genres (genre_id),
  CONSTRAINT fk_games_publisher
    FOREIGN KEY (publisher_id) REFERENCES publishers (publisher_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sales (
  game_id INT UNSIGNED NOT NULL,
  na_sales DECIMAL(10,2) NOT NULL,
  eu_sales DECIMAL(10,2) NOT NULL,
  jp_sales DECIMAL(10,2) NOT NULL,
  other_sales DECIMAL(10,2) NOT NULL,
  global_sales DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (game_id),
  KEY idx_sales_global_sales (global_sales),
  CONSTRAINT fk_sales_game
    FOREIGN KEY (game_id) REFERENCES games (game_id)
) ENGINE=InnoDB;
