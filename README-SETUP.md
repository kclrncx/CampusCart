CAMPUSCART - STUDENT MARKETPLACE
================================

WHAT IS INCLUDED
----------------
- CampusCart homepage, product cards, search, filters, details and cart
- Empty product catalog on first launch; products appear when sellers add listings
- Email/password registration and login with email verification using Firebase Authentication
- Password visibility toggle and password reset email link
- Account side panel with profile details and account removal request submission
- Buyer and seller account roles
- Seller dashboard: create, edit and delete your own product listings
- Direct product photo uploads to Firebase Storage (smaller than 5 MB per image)
- Cart saved to a signed-in buyer's account; guest cart stays in this browser and merges at login
- Firestore product listings that appear in the public shop
- Buyer-to-seller conversations and real-time message updates
- Firestore security rules in src/firestore.rules

IMPORTANT BEFORE TESTING
------------------------
The Firebase web-app configuration in src/firebase-config.js points to
campuscart-21f9b, the same project used by CampusCart-login_page. Both folders
therefore use the same Firebase Authentication accounts and Firebase data.
Before testing, complete these steps:

1. Open https://console.firebase.google.com/ and select your CampusCart project.
2. Open Project settings (gear icon) > General.
3. Under Your apps, select your Web app. If you do not have one, add a Web app.
4. Confirm that the Firebase web configuration in src/firebase-config.js matches your project.
5. In this Firebase project, enable Email/Password under Authentication > Sign-in method.
6. Under Authentication > Settings > Authorized domains, add localhost for local testing and your GitHub Pages hostname (for example, kclrncx.github.io).
7. In Firebase Console > Firestore Database, create a database if one does not
   exist. Open Rules, replace the rules with the contents of src/firestore.rules,
   and publish them. This includes permissions for saved carts and account removal
   requests.
8. Cloud Storage for Firebase requires the Blaze pay-as-you-go plan to provision
   or use a bucket. Review Firebase pricing and billing before enabling it.
   In Firebase Console > Storage, create or enable a storage bucket. Open the
   Storage Rules tab, replace the rules with src/storage.rules, and publish them.
9. Confirm that the bucket name in src/firebase-config.js matches the Storage
   bucket shown in Project settings > Your apps.
10. Run the project with VS Code Live Server. Do not open index.html as a file:// URL.
   The Firebase SDK is loaded from Google's CDN, so internet access is required.

HOW TO TEST
-----------
1. Register a Buyer / Student account using an inbox you can access and a password with at least 8 characters.
2. Open the verification email and click its link, then log in.
3. Log out, register a Seller account, verify its email, and log in. Seller Dashboard will appear in the navigation.
4. The shop starts empty until a seller publishes a listing. Add a product with a name, category, price and description. Upload an image smaller than 5 MB or enter a photo URL.
5. Log out and log in as the buyer. The seller's listing should appear in the shop.
6. Open that product and choose Message seller.
7. Send a message, then log in as the seller to reply from Messages.
8. Log back in as the seller to edit or delete the listing. You can upload a replacement image while editing.
9. Add products to the cart, log in, then reload the page or sign in on another device to restore the account cart. A guest cart stays in the current browser and merges into the account at login.

FIRESTORE COLLECTIONS
---------------------
users/{uid}
  name, email, role, createdAt

accountDeletionRequests/{uid}
  uid, email, name, role, status, requestedAt

products/{productId}
  name, category, price, image, imagePath (uploaded files), description,
  ownerId, ownerName, createdAt, updatedAt

conversations/{conversationId}
  participants, participantNames, productId, productName, updatedAt

conversations/{conversationId}/messages/{messageId}
  text, senderId, createdAt

carts/{uid}
  items: { productId: quantity }, updatedAt

PROJECT LIMITATIONS / SECURITY NOTES
------------------------------------
- This is a school-project prototype, not a production marketplace.
- Account role is selected during registration. For a real marketplace, seller
  accounts should be approved by an administrator instead of self-selected.
- Account removal is submitted as a pending request. A project administrator must
  review documents in Firestore's `accountDeletionRequests` collection and remove
  the Auth account and associated user data manually; the site does not delete
  accounts automatically.
- Product photos can be uploaded to Firebase Storage or provided as a public image URL.
- Checkout, payment processing, order fulfillment and push notifications are not included.
- Signed-in carts are stored in Firestore. Signed-out guest carts use this browser's local storage until login.
- The included Firestore rules protect product ownership and conversation membership.
- Never put Firebase Admin SDK credentials or service-account private keys in this website.


DESIGN
------
The stylesheet uses the orange, pink and purple gradient marketplace design.
A product visibility rule is included to prevent product cards from remaining
hidden if the old reveal animation class is not added.
