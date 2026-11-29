CREATE TABLE IF NOT EXISTS search.geo_cities (
  city text NOT NULL,
  country char(2) NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  PRIMARY KEY (city, country)
);
CREATE INDEX IF NOT EXISTS geo_city_idx ON search.geo_cities (lower(city));
