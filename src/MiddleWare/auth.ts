import { NextFunction, Request, Response } from "express";

const express = require("express");

export const customAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers["authorization"];

  if (authHeader) {
    const auth = Buffer.from(authHeader.split(" ")[1], "base64").toString(
      "utf8"
    );
    const [username, password] = auth.split(":");

    console.log(
      username,
      password,
      process.env.user_Name,
      process.env.password
    );

    if (
      process.env.user_Name === username &&
      process.env.password === password
    ) {
      next();
    } 
    else {
      return res.status(401).send("Invalid username and password");
    }
  } else {
    return res.status(401).send("No credentials provided");
  }
};
