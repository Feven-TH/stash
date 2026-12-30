package database

import (
    "fmt"
    "time"

    "gorm.io/driver/postgres"
    "gorm.io/gorm"
)

func Connect(dsn string) (*gorm.DB, error) {
    if dsn == "" {
        return nil, fmt.Errorf("DATABASE_URL is missing")
    }

    db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
    if err != nil {
        return nil, err
    }

    sqlDB, err := db.DB()
    if err != nil {
        return nil, err
    }

    sqlDB.SetMaxOpenConns(5)
    sqlDB.SetMaxIdleConns(1)
    sqlDB.SetConnMaxIdleTime(2 * time.Minute)

    if err := sqlDB.Ping(); err != nil {
        sqlDB.Close()
        return nil, err
    }

    return db, nil
}