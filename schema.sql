-- Aavas database schema (MySQL 8). The server runs this automatically on start.
CREATE DATABASE IF NOT EXISTS aavas CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE aavas;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  username VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  phone VARCHAR(10) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role ENUM('user','landlord','admin') NOT NULL DEFAULT 'user',
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(48) PRIMARY KEY,
  user_id VARCHAR(32) NOT NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS listings (
  id VARCHAR(32) PRIMARY KEY,
  owner_id VARCHAR(32) NOT NULL,
  title VARCHAR(120) NOT NULL,
  area VARCHAR(20) NOT NULL,
  type VARCHAR(20) NOT NULL,
  price INT NOT NULL,
  beds INT NOT NULL DEFAULT 1,
  specs VARCHAR(200) NOT NULL,
  landmark VARCHAR(200) NOT NULL,
  rules VARCHAR(200) NOT NULL,
  amenities JSON NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 0,
  reviews INT NOT NULL DEFAULT 0,
  verified TINYINT(1) NOT NULL DEFAULT 0,
  hue SMALLINT NOT NULL DEFAULT 180,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Bookings keep their money history even if a listing or account is removed.
CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(32) PRIMARY KEY,
  listing_id VARCHAR(32) NULL,
  user_id VARCHAR(32) NULL,
  landlord_id VARCHAR(32) NULL,
  amount INT NOT NULL,
  status ENUM('held','released','refunded','disputed') NOT NULL DEFAULT 'held',
  created_at DATETIME NOT NULL,
  FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (landlord_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS visits (
  id VARCHAR(32) PRIMARY KEY,
  listing_id VARCHAR(32) NOT NULL,
  user_id VARCHAR(32) NOT NULL,
  visit_date VARCHAR(10) NOT NULL,
  visit_time VARCHAR(10) NOT NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS landlord_requests (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(10) NOT NULL,
  email VARCHAR(120) NOT NULL,
  area VARCHAR(20) NOT NULL,
  property_name VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_listings (
  user_id VARCHAR(32) NOT NULL,
  listing_id VARCHAR(32) NOT NULL,
  PRIMARY KEY (user_id, listing_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE
);
