import express from "express";
import pg from "pg";
import bodyParser from "body-parser";
import env from "dotenv";
import bcrypt from "bcrypt";
import session from "express-session";

// setting up
const app = express();
const port = 3000;
env.config();
const saltRound = 8;

// middleware
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(
  session({
    secret: "secret",
    resave: false,
    saveUninitialized: true,
    cookie: {
      maxAge: 1000 * 60 * 60 * 24,
    },
  })
);

app.use(function (req, res, next) {
  res.locals.user = req.session.user || null;
  res.locals.isAuthenticated = !!req.session.user; // Convert to boolean
  next();
});

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: {rejectUnauthorized: false}
});


if (db.connect()) {
  console.log("Database connected Successfully");
}

let items = [];
let allItems = [];

// get method
app.get("/", (req, res) => {
  res.render("index.ejs");
});

app.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/createlist");
  } else {
    res.render("login.ejs", { error: req.query.error });
  }
});

app.get("/register", (req, res) => {
  if (req.session.user) {
    return res.redirect("/createlist");
  }
  res.render("register.ejs", { error: req.query.error });
});

app.get("/tasklist", async (req, res) => {
  if (req.session.user) {
    const result = await db.query("SELECT name, task, auth_id FROM list INNER JOIN users ON users.id = list.auth_id");
    if (result) {
      allItems = result.rows;
      res.render("taskList.ejs", {
        alltask: allItems,
      });
    } else {
      console.log("something went wrong");
    }
  } else {
    res.redirect("/login");
  }

});

app.get("/mylist", async (req, res) => {
  const userID = req.session.user.id;
  if (req.session.user) {
    // const result = await db.query("SELECT name, task, auth_id FROM list INNER JOIN users ON users.id = list.auth_id WHERE auth_id=$1;", [userID]);
    const result = await db.query(
  "SELECT list.id, users.name, list.task, list.auth_id FROM list INNER JOIN users ON users.id = list.auth_id WHERE auth_id = $1;", 
  [userID]
);
    if (result) {
      items = result.rows;
      res.render("myList.ejs", {
        listItems: items,
      });
    } else {
      console.log("something went wrong");
    }
  } else {
    res.redirect("/login");
  }
});

app.get("/createlist", (req, res) => {
  if (req.session.user) {
    res.render("createList.ejs");
  } else {
    res.redirect("/login");
  }
});

app.get("/about", (req, res) => {
  res.render("about.ejs");
});

app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.log("Error during logout:", err);
      return res.redirect("/");
    }
    res.clearCookie("connect.sid"); // Clear the session cookie
    res.redirect("/");
  });
});

// POST routes
app.post("/login", async (req, res) => {
  const email = req.body.username;
  const password = req.body.password;
  try {
    // Check if user exists
    const result = await db.query("SELECT * FROM users WHERE email = $1", [
      email,
    ]);
    if (result.rows.length > 0) {
      const user = result.rows[0];
      const storedHashedPassword = user.password;
      const validPassword = await bcrypt.compare(
        password,
        storedHashedPassword
      );
      if (!validPassword) {
        res.send("Password Doesn't Match");
      } else {
        // Store user in session (don't store password)
        req.session.user = {
          id: user.id,
          email: user.email,
        };
        res.redirect("/createlist");
      }
    } else {
      res.send("User not created");
    }
  } catch (error) {
    res.send("error")
  }
});

app.post("/register", async (req, res) => {
  const email = req.body.username;
  const password = req.body.password;
  const name = req.body.name;
  try {
    // Check if user already exists
    const emailCheck = await db.query("SELECT * FROM users WHERE email = $1", [
      email,
    ]);
    if (emailCheck.rows.length > 0) {
      res.send("Email already exists. Try loggin in.");
    } else {
      bcrypt.hash(password, saltRound, async (err, hashedPassword) => {
        if (err) {
          console.log("Error hasing password:", err);
          res.send("Something went wrong");
        } else {
          const result = await db.query(
            "INSERT INTO users (email, password, name) VALUES ($1, $2, $3) RETURNING id, email",
            [email, hashedPassword, name]
          );
          const newUser = result.rows[0];
          // Store user in session
          req.session.user = {
            id: newUser.id,
            email: newUser.email,
            name: newUser.name
          };
          res.redirect("/createlist");
        }
      });
    }
  } catch (error) {
    res.send("Error creating user");
  }
});


app.post("/createtask", (req, res) => {
  const task = req.body.task;
  const userId = req.session.user.id;
  try {

    if (task.length <= 0) {
      res.send("Task can't be empty");
    } else {
      const result = db.query("INSERT INTO list (task, auth_id) VALUES ($1, $2)", [task, userId]);
      if (result) {
        console.log("Task Created");
        res.redirect("/createlist");

      } else {
        res.send("Error creating task");
      }
    }

  } catch (err) {
    res.send(err);
  }

});

app.post("/delete", async (req, res) => {
  if(!req.session.user){
    return res.redirect("/login");
  }
  const taskId = req.body.taskId;
  const userId = req.session.user.id;

  if (!taskId) {
    console.error(" !! taskId is missing in form submission");
    return res.redirect("/mylist");
  }

  try{
    const result = await db.query("DELETE FROM list WHERE id = $1 AND auth_id = $2",
      [taskId, userId]);
     if(result){
       res.redirect("/mylist");
     }else{
      console.log("error deleting task");
     } 
   
  }catch(error){
    console.error("Error deleting item", error);
  }
});


// starting server
app.listen(port, () => {
  console.log(`Server starting at ${port}`);
});
