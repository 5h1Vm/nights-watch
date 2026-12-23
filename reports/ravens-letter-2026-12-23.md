# The Raven's Letter

*Castle Black, 23 December 2026*

> *To the Lord Commander*
>
> **The night is over, and the Wall stands.**
>
> 55 issues at the gate. **54 fixed. 1 open.**
>
> Dark wings, dark words: 1 private key lies open in the code. **Only you can change it.**
>
> *The Raven, after 6.0 hours on watch*

## Your orders

- [ ] **Change the key in `artifacts/cert/server.key`.** It is a private key, and anyone who has the code has it too.
  1. Make a new key and switch off the old one.
  2. Remove the old key from the git history.

  The crew cannot do this for you. Deleting the file does not make a leaked key safe.

## The night

```text
hour 0  ████████████████████████████████████████  55 left
hour 1  ██████████████████······················  25 left
hour 2  ███████·································  9 left
hour 3  ███·····································  4 left
hour 4  ██······································  3 left
hour 5  █·······································  2 left
hour 6  █·······································  1 left
```

## The hardest fights

| File | Tries | How it went |
| --- | --- | --- |
| `app/routes/index.js` | 7 | held out → held out → held out → held out → held out → held out → won |
| `app/routes/research.js` | 6 | 1 of 2 → held out → held out → held out → held out → won |
| `app/routes/profile.js` | 4 | 2 of 3 → held out → held out → won |
| `app/routes/contributions.js` | 2 | 6 of 9 → won |
| `app/routes/session.js` | 2 | 1 of 2 → won |
| `config/env/test.js` | 2 | refused → won |

## Turned away at the gate

The Maester refused 2 bad fixes and put the files back.

| File | Why | Now |
| --- | --- | --- |
| `artifacts/cert/server.key` | The edit removed the file instead of fixing it. | Still open |
| `config/env/test.js` | The edit told the scanner to look away. | Fixed properly later |

## Every file healed

26 files. Open one to see the exact change.

<details><summary><b>app/routes/contributions.js</b>: Code injection · Runs text as code · Old number functions</summary>

~~~diff
@@ -29,9 +29,9 @@ function ContributionsHandler(db) {
 
         /*jslint evil: true */
         // Insecure use of eval() to parse inputs
-        const preTax = eval(req.body.preTax);
-        const afterTax = eval(req.body.afterTax);
-        const roth = eval(req.body.roth);
+        const preTax = Number.parseInt(req.body.preTax);
+        const afterTax = Number.parseInt(req.body.afterTax);
+        const roth = Number.parseInt(req.body.roth);
 
         /*
         //Fix for A1 -1 SSJS Injection attacks - uses alternate method to eval
@@ -44,7 +44,7 @@ function ContributionsHandler(db) {
         } = req.session;
 
         //validate contributions
-        const validations = [isNaN(preTax), isNaN(afterTax), isNaN(roth), preTax < 0, afterTax < 0, roth < 0];
+        const validations = [Number.isNaN(preTax), Number.isNaN(afterTax), Number.isNaN(roth), preTax < 0, afterTax < 0, roth < 0];
         const isInvalid = validations.some(validation => validation);
         if (isInvalid) {
             return res.render("contributions", {
~~~

</details>

<details><summary><b>artifacts/db-reset.js</b>: Password hash in the code · Errors not handled</summary>

~~~diff
@@ -16,7 +16,6 @@ const USERS_TO_INSERT = [
         "firstName": "Node Goat",
         "lastName": "Admin",
         "password": "Admin_123",
-        //"password" : "[hidden]", // Admin_123
         "isAdmin": true
     }, {
         "_id": 2,
@@ -25,7 +24,6 @@ const USERS_TO_INSERT = [
         "lastName": "Doe",
         "benefitStartDate": "2030-01-10",
         "password": "User1_123"
-        // "password" : "[hidden]",// User1_123
     }, {
         "_id": 3,
         "userName": "user2",
@@ -33,7 +31,6 @@ const USERS_TO_INSERT = [
         "lastName": "Smith",
         "benefitStartDate": "2025-11-30",
         "password": "User2_123"
-        //"password" : "[hidden]", // User2_123
     }];
 
 const tryDropCollection = (db, name) => {
@@ -131,5 +128,9 @@ MongoClient.connect(db, (err, db) =>  {
             });
 
         });
+    }).catch((err) => {
+        console.log("ERROR: drop collections");
+        console.log(JSON.stringify(err));
+        process.exit(1);
     });
 });
~~~

</details>

<details><summary><b>app/data/user-dao.js</b>: NoSQL injection · Old number functions</summary>

~~~diff
@@ -89,20 +89,20 @@ function UserDAO(db) {
         };
 
         usersCol.findOne({
-            userName: userName
+            userName: String(userName)
         }, validateUserDoc);
     };
 
     // This is the good one, see the next function
     this.getUserById = (userId, callback) => {
         usersCol.findOne({
-            _id: parseInt(userId)
+            _id: Number.parseInt(userId)
         }, callback);
     };
 
     this.getUserByUserName = (userName, callback) => {
         usersCol.findOne({
-            userName: userName
+            userName: String(userName)
         }, callback);
     };
~~~

</details>

<details><summary><b>Dockerfile</b>: Versions not locked · Install scripts allowed · Copies every file into the image</summary>

~~~diff
@@ -2,7 +2,7 @@ FROM node:12-alpine
 ENV WORKDIR /usr/src/app/
 WORKDIR $WORKDIR
 COPY package*.json $WORKDIR
-RUN npm install --production --no-cache
+RUN npm ci --ignore-scripts
 
 FROM node:12-alpine
 ENV USER node
@@ -10,7 +10,10 @@ ENV WORKDIR /home/$USER/app
 WORKDIR $WORKDIR
 COPY --from=0 /usr/src/app/node_modules node_modules
 RUN chown $USER:$USER $WORKDIR
-COPY --chown=node . $WORKDIR
+COPY --chown=node package.json $WORKDIR/
+COPY --chown=node server.js $WORKDIR/
+COPY --chown=node app $WORKDIR/app
+COPY --chown=node config $WORKDIR/config
 # In production environment uncomment the next line
 #RUN chown -R $USER:$USER /home/$USER && chmod -R g-s,o-rx /home/$USER && chmod -R o-wrx $WORKDIR
 # Then all further actions including running the containers should be done under non-root user.
~~~

</details>

<details><summary><b>app/routes/research.js</b>: Server can be sent to any address · Cross-site scripting</summary>

~~~diff
@@ -1,5 +1,6 @@
 const ResearchDAO = require("../data/research-dao").ResearchDAO;
 const needle = require("needle");
+const ESAPI = require("node-esapi");
 const {
     environmentalScripts
 } = require("../../config/config");
@@ -9,10 +10,27 @@ function ResearchHandler(db) {
 
     const researchDAO = new ResearchDAO(db);
 
+    const YAHOO_FINANCE_URL = "https://finance.yahoo.com/quote/";
+
+    const symbolPattern = /^[A-Za-z0-9.]+$/;
+
+    function escapeHtml(unsafe) {
+        return String(unsafe)
+            .replace(/&/g, "&amp;")
+            .replace(/</g, "&lt;")
+            .replace(/>/g, "&gt;")
+            .replace(/\"/g, "&quot;")
+            .replace(/'/g, "&#039;");
+    }
+
     this.displayResearch = (req, res) => {
 
         if (req.query.symbol) {
-            const url = req.query.url + req.query.symbol;
+            const symbol = req.query.symbol;
+            if (!symbolPattern.test(symbol)) {
+                return res.status(400).send("Invalid stock symbol");
+            }
+            const url = YAHOO_FINANCE_URL + encodeURIComponent(symbol);
             return needle.get(url, (error, newResponse, body) => {
                 if (!error && newResponse.statusCode === 200) {
                     res.writeHead(200, {
@@ -22,7 +40,7 @@ function ResearchHandler(db) {
                 res.write("<h1>The following is the stock information you requested.</h1>\n\n");
                 res.write("\n\n");
                 if (body) {
-                    res.write(body);
+                    res.write(ESAPI.encoder().encodeForHTML(body));
                 }
                 return res.end();
             });
~~~

</details>

<details><summary><b>app/data/allocations-dao.js</b>: Old number functions · Code injection</summary>

~~~diff
@@ -16,7 +16,7 @@ const AllocationsDAO = function(db){
     const userDAO = new UserDAO(db);
 
     this.update = (userId, stocks, funds, bonds, callback) => {
-        const parsedUserId = parseInt(userId);
+        const parsedUserId = Number.parseInt(userId);
 
         // Create allocations document
         const allocations = {
@@ -55,7 +55,7 @@ const AllocationsDAO = function(db){
     };
 
     this.getByUserIdAndThreshold = (userId, threshold, callback) => {
-        const parsedUserId = parseInt(userId);
+        const parsedUserId = Number.parseInt(userId);
 
         const searchCriteria = () => {
 
@@ -75,7 +75,7 @@ const AllocationsDAO = function(db){
                 throw `The user supplied threshold: ${parsedThreshold} was not valid.`;
                 */
                 return {
-                    $where: `this.userId == ${parsedUserId} && this.stocks > '${threshold}'`
+                    $where: `this.userId == ${parsedUserId} && this.stocks > ${Number.parseInt(threshold, 10)}`
                 };
             }
             return {
~~~

</details>

<details><summary><b>app/views/contributions.html</b>: Form field without a label</summary>

~~~diff
@@ -61,28 +61,28 @@
                             <tbody>
 
                                 <tr>
-                                    <td>Employee Pre-Tax</td>
+                                    <td><label for="preTax">Employee Pre-Tax</label></td>
                                     <td>{{ preTax |default(0)}} %</td>
                                     <td>
-                                        <input type="text" name="preTax" value="0"></input>
+                                        <input type="text" id="preTax" name="preTax" value="0"></input>
                                         <span>%</span>
-                                    </td>
+                                    </td
                                 </tr>
                                 <tr>
-                                    <td>Roth Contribution</td>
+                                    <td><label for="roth">Roth Contribution</label></td>
                                     <td>{{ roth |default(0)}} %</td>
                                     <td>
-                                        <input type="text" name="roth" value="0"></input>
+                                        <input type="text" id="roth" name="roth" value="0"></input>
                                         <span>%</span>
-                                    </td>
+                                    </td
                                 </tr>
                                 <tr>
-                                    <td>Employee After Tax</td>
+                                    <td><label for="afterTax">Employee After Tax</label></td>
                                     <td>{{ afterTax |default(0)}} %</td>
                                     <td>
-                                        <input type="text" name="afterTax" value="0"></input>
+                                        <input type="text" id="afterTax" name="afterTax" value="0"></input>
                                         <span>%</span>
-                                    </td>
+                                    </td
                                 </tr>
                             </tbody>
                         </table>
~~~

</details>

<details><summary><b>app/views/tutorial/a9.html</b>: Outdated page tag</summary>

~~~diff
@@ -145,23 +145,17 @@
 
                                 <li>
                                     <code>
-                                        <xmp>
                                             [Nice try](javascript:alert(1))
-                                        </xmp>
                                     </code>
                                 </li>
                                 <li>
                                     <code>
-                                        <xmp>
                                             [Hi there](javascript&#58;alert(1&#41;)
-                                        </xmp>
                                     </code>
                                 </li>
                                 <li>
                                     <code>
-                                        <xmp>
                                             [I'm here!](javascript&#58this;alert(1&#41;)
-                                        </xmp>
                                     </code>
                                 </li>
                             </ol>
~~~

</details>

<details><summary><b>app/routes/profile.js</b>: Old number functions · Slow pattern, can freeze the app · Slow pattern</summary>

~~~diff
@@ -17,7 +17,7 @@ function ProfileHandler(db) {
 
 
 
-        profile.getByUserId(parseInt(userId), (err, doc) => {
+        profile.getByUserId(Number.parseInt(userId), (err, doc) => {
             if (err) return next(err);
             doc.userId = userId;
 
@@ -56,7 +56,7 @@ function ProfileHandler(db) {
         // --
         // The Fix: Instead of using greedy quantifiers the same regex will work if we omit the second quantifier +
         // const regexPattern = /([0-9]+)\#/;
-        const regexPattern = /([0-9]+)+\#/;
+        const regexPattern = /^[0-9]+#$/;
         // Allow only numbers with a suffix of the letter #, for example: 'XXXXXX#'
         const testComplyWithRequirements = regexPattern.test(bankRouting);
         // if the regex test fails we do not allow saving
@@ -80,7 +80,7 @@ function ProfileHandler(db) {
         } = req.session;
 
         profile.updateUser(
-            parseInt(userId),
+            Number.parseInt(userId),
             firstName,
             lastName,
             ssn,
~~~

</details>

<details><summary><b>server.js</b>: Page escaping turned off · Files served in the wrong order</summary>

~~~diff
@@ -75,6 +75,8 @@ MongoClient.connect(db, (err, db) => {
     }));
 
     // Enable session management using express middleware
+    app.use(express.static(`${__dirname}/app/assets`));
+
     app.use(session({
         // genid: (req) => {
         //    return genuuid() // use UUIDs for session IDs
@@ -116,10 +118,6 @@ MongoClient.connect(db, (err, db) => {
     app.engine(".html", consolidate.swig);
     app.set("view engine", "html");
     app.set("views", `${__dirname}/app/views`);
-    // Fix for A5 - Security MisConfig
-    // TODO: make sure assets are declared before app.use(session())
-    app.use(express.static(`${__dirname}/app/assets`));
-
 
     // Initializing marked library
     // Fix for A9 - Insecure Dependencies
@@ -133,8 +131,7 @@ MongoClient.connect(db, (err, db) => {
 
     // Template system setup
     swig.setDefaults({
-        // Autoescape disabled
-        autoescape: false
+        autoescape: true
         /*
         // Fix for A3 - XSS, enable auto escaping
         autoescape: true // default value
~~~

</details>

<details><summary><b>app/routes/index.js</b>: Open redirect</summary>

~~~diff
@@ -68,8 +68,8 @@ const index = (app, db) => {
 
     // Handle redirect for learning resources link
     app.get("/learn", isLoggedIn, (req, res) => {
-        // Insecure way to handle redirects by taking redirect url from query string
-        return res.redirect(req.query.url);
+        // Do not redirect based on user input to prevent open redirect
+        return res.redirect("/");
     });
 
     // Research Page
~~~

</details>

<details><summary><b>app/views/signup.html</b>: Form field without a label</summary>

~~~diff
@@ -87,7 +87,7 @@
                                 </div>
 
                                 <div class="form-group">
-                                    <label for="lastname">Password</label>
+                                    <label for="password">Password</label>
                                     <input type="password" class="form-control" id="password" name="password" value="{{password}}" placeholder="Enter password">
                                 </div>
 
@@ -98,7 +98,7 @@
 
 
                                 <div class="form-group">
-                                    <label for="verify">Email (Optional)</label>
+                                    <label for="email">Email (Optional)</label>
                                     <input type="email" class="form-control" id="email" name="email" value="{{email}}" placeholder="Enter email">
                                 </div>
                                 <input type="hidden" name="_csrf" value="{{csrftoken}}"></input>
~~~

</details>

<details><summary><b>app/routes/session.js</b>: Slow pattern · Log injection</summary>

~~~diff
@@ -61,7 +61,7 @@ function SessionHandler(db) {
             const invalidPasswordErrorMessage = "Invalid password";
             if (err) {
                 if (err.noSuchUser) {
-                    console.log("Error: attempt to login with invalid user: ", userName);
+                    console.log("Error: attempt to login with invalid user: ", userName.replace(/(\r\n|\r|\n)/g, '_'));
 
                     // Fix for A1 - 3 Log Injection - encode/sanitize input for CRLF Injection
                     // that could result in log forging:
@@ -140,7 +140,7 @@ function SessionHandler(db) {
         const USER_RE = /^.{1,20}$/;
         const FNAME_RE = /^.{1,100}$/;
         const LNAME_RE = /^.{1,100}$/;
-        const EMAIL_RE = /^[\S]+@[\S]+\.[\S]+$/;
+        const EMAIL_RE = /^[^\s@]+@[^\s@.]+\.[^\s@]+$;/
         const PASS_RE = /^.{1,20}$/;
         /*
         //Fix for A2-2 - Broken Authentication -  requires stronger password
~~~

</details>

<details><summary><b>.github/workflows/e2e-test.yml</b>: Install scripts allowed</summary>

~~~diff
@@ -32,7 +32,7 @@ jobs:
 
       - name: Install dependencies
         run: |
-          npm ci
+          npm ci --ignore-scripts
           npm run cy:verify
 
       - name: Start MongoDB
~~~

</details>

<details><summary><b>app/routes/error.js</b>: Shows inner errors to visitors</summary>

~~~diff
@@ -8,7 +8,7 @@ const errorHandler = (err, req, res,next) => {
     console.error(err.stack);
     res.status(500);
     res.render("error-template", {
-        error: err
+        error: err.message
     });
 };
~~~

</details>

<details><summary><b>app/views/allocations.html</b>: Form field without a label</summary>

~~~diff
@@ -19,7 +19,8 @@
                         The attacker, or user should not be able to enter anything other than 0-99.              
                         Also implement fix in allocations-dao.js-->
                         <!--<input type="number" min="0" max="99" class="form-control" placeholder="Stocks Threshold" name="threshold" />-->
-                        <input type="text" class="form-control" placeholder="Stocks Threshold" name="threshold" />
+                        <label for="threshold">Stocks Threshold</label>
+                        <input type="text" id="threshold" class="form-control" placeholder="Stocks Threshold" name="threshold" />
                         <p class="help-block">Using above threshold value, it will return all assets allocation above the specified stocks percentage number.</p>
                     </div>
~~~

</details>

<details><summary><b>app/views/benefits.html</b>: Form field without a label</summary>

~~~diff
@@ -54,7 +54,8 @@
                             <form method="POST" action="/benefits">
                                 <div class="input-group">
                                     <input type="hidden" name="userId" value="{{user._id.toString()}}"></input>
-                                    <input type="date" class="form-control" name="benefitStartDate" value="{{user.benefitStartDate}}"></input>
+                                    <input type="date" class="form-control" name="benefitStartDate" value="{{user.benefitStartDate}}" id="benefitStartDate-{{user._id.toString()}}"></input>
+                                    <label for="benefitStartDate-{{user._id.toString()}}" class="sr-only">Benefits Start Date</label>
                                     <span class="input-group-btn">
                                         <button type="submit" class="btn btn-default">Save</button>
                                     </span>
~~~

</details>

<details><summary><b>app/views/error-template.html</b>: Page language missing</summary>

~~~diff
@@ -1,5 +1,5 @@
 <!doctype HTML>
-<html>
+<html lang="en">
 
 <head>
     <title>Internal Error</title>
~~~

</details>

<details><summary><b>app/views/memos.html</b>: Form field without a label</summary>

~~~diff
@@ -15,7 +15,8 @@
                 <form action="/memos" method="post" role="search">
 
                     <div class="form-group">
-                        <textarea class="form-control" name="memo"></textarea>
+                        <label for="memo">Memo</label>
+                        <textarea class="form-control" id="memo" name="memo"></textarea>
                         <p class="help-block">You may use Markdown syntax to format your memo</p>
                     </div>
~~~

</details>

<details><summary><b>app/views/research.html</b>: Form field without a label</summary>

~~~diff
@@ -15,7 +15,8 @@
                 <form action="/research" method="get" role="search">
                     <div class="form-group">
                         <input type="hidden" id="url" name="url" value="https://finance.yahoo.com/quote/"/>
-                        <input type="text" class="form-control" placeholder="Stock Symbol" name="symbol" />
+                        <label for="symbol" class="control-label">Stock Symbol</label>
+                        <input type="text" class="form-control" placeholder="Stock Symbol" id="symbol" name="symbol" />
                         <p class="help-block">Enter Stock Symbol.</p>
                     </div>
~~~

</details>

<details><summary><b>app/data/profile-dao.js</b>: Old number functions</summary>

~~~diff
@@ -76,7 +76,7 @@ function ProfileDAO(db) {
         */
 
         users.update({
-                _id: parseInt(userId)
+                _id: Number.parseInt(userId)
             }, {
                 $set: user
             },
@@ -93,7 +93,7 @@ function ProfileDAO(db) {
 
     this.getByUserId = (userId, callback) => {
         users.findOne({
-                _id: parseInt(userId)
+                _id: Number.parseInt(userId)
             },
             (err, user) => {
                 if (err) return callback(err, null);
~~~

</details>

<details><summary><b>app/views/tutorial/a5.html</b>: Two links, same name</summary>

~~~diff
@@ -48,7 +48,7 @@
                 <ul>
                     <li>
                         Use latest stable version of node.js and express (or other web framework you are using). Keep a watch on published vulnerabilities of these. The vulnerabilities for node.js and express.js can be found <a href="http://blog.nodejs.org/vulnerability/">here</a> and
-                        <a href="http://expressjs.com/advanced/security-updates.html">here</a>, respectively.
+                        <a href="http://expressjs.com/advanced/security-updates.html">here (express)</a>, respectively.
                     </li>
                     <li>
                         Do not run application with root privileges. It may seem necessary to run as root user to access privileged ports such as 80. However, this can achieved either by starting server as root and then downgrading the non-privileged user after listening on port 80 is established, or using a separate proxy, or using port mapping.</li>
~~~

</details>

<details><summary><b>config/env/development.js</b>: Fixed IP address</summary>

~~~diff
@@ -1,6 +1,6 @@
 module.exports = {
    // If you want to debug regression tests, you will need the following which is also in the test config:
-   zapHostName: "192.168.56.20",
+   zapHostName: "localhost",
    zapPort: "8080",
    // Required from Zap 2.4.1. This key is set in Zap Options -> API _Api Key.
    zapApiKey: "v9dn0balpqas1pcc281tn5ood1",
~~~

</details>

<details><summary><b>config/env/test.js</b>: Fixed IP address</summary>

~~~diff
@@ -1,6 +1,6 @@
 module.exports = {
    // If you want to debug regression tests, you will need the following.
-   zapHostName: "192.168.56.20",
+   zapHostName: "localhost",
    zapPort: "8080",
    // Required from Zap 2.4.1. This key is set in Zap Options -> API _Api Key.
    zapApiKey: "v9dn0balpqas1pcc281tn5ood1",
~~~

</details>

<details><summary><b>app/data/benefits-dao.js</b>: Old number functions</summary>

~~~diff
@@ -22,7 +22,7 @@ function BenefitsDAO(db) {
 
     this.updateBenefits = (userId, startDate, callback) => {
         usersCol.update({
-                _id: parseInt(userId)
+                _id: Number.parseInt(userId)
             }, {
                 $set: {
                     benefitStartDate: startDate
~~~

</details>

<details><summary><b>app/data/contributions-dao.js</b>: Old number functions</summary>

~~~diff
@@ -15,7 +15,7 @@ function ContributionsDAO(db) {
     const userDAO = new UserDAO(db);
 
     this.update = (userId, preTax, afterTax, roth, callback) => {
-        const parsedUserId = parseInt(userId);
+        const parsedUserId = Number.parseInt(userId);
 
         // Create contributions document
         const contributions = {
~~~

</details>

## What this letter does not promise

Fixed means SonarQube scanned the file again and the issue was gone, with no new one in its place. The crew did not use the app itself. Try it before you ship.

---

*And now our watch is ended.*
