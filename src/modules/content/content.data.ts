// المحتوى ده منقول حرفيًا من نصوص الواجهة الحالية (app_ar.arb / app_en.arb). مفيش نص قانوني جديد.
// ملاحظة: النص بيوصف شغل التطبيق حاليًا وهو مش سياسة قانونية، ولازم مراجعة قبل اعتماده.
export type Lang = 'ar' | 'en';
export type Localized = Record<Lang, string>;
export interface ContentSection { id: string; heading: Localized; body: Localized }
export interface ContentDoc { draft: boolean; title: Localized; sections: ContentSection[] }
export const CONTENT_VERSION = '2026-11-24';
export const DRAFT_NOTICE: Localized = {
  "ar": "النص ده بيوصف شغل التطبيق حاليًا. مش سياسة قانونية.",
  "en": "This text describes how the app currently works. It is not a legal policy."
};
export const CONTENT: Record<'privacy' | 'terms' | 'faq' | 'about', ContentDoc> = {
  "privacy": {
    "draft": true,
    "title": {
      "ar": "سياسة الخصوصية",
      "en": "Privacy policy"
    },
    "sections": [
      {
        "id": "data",
        "heading": {
          "ar": "البيانات اللي بنحتفظ بيها",
          "en": "Data we keep"
        },
        "body": {
          "ar": "اسمك ورقم موبايلك وفصيلة دمك وموقعك وحالة إتاحتك والطلبات والتعهدات والمنشورات اللي بتعملها بتتخزن على سيرفر التطبيق. رقم التواصل في الطلب بيظهر بس للي بيتعهد بالتبرع. بيانات التبرع هي اللي سجلتها بنفسك.",
          "en": "Your name, mobile number, blood type, location, availability and the requests, pledges and posts you create are stored on the app's server. A request's contact phone is shown only to people who pledge to it. Donation entries are what you reported yourself."
        }
      },
      {
        "id": "contact",
        "heading": {
          "ar": "بيانات التواصل والموقع",
          "en": "Contact and location data"
        },
        "body": {
          "ar": "متكتبش بيانات مريض حقيقية في الطلب. استخدم بس اللي يلزم للتنسيق، زي المستشفى والفصيلة ورقم تواصل.",
          "en": "Don't enter real patient details in a request. Use only the information needed to coordinate a donation, such as hospital, blood type and a contact number."
        }
      },
      {
        "id": "control",
        "heading": {
          "ar": "حقوق المستخدم والتواصل",
          "en": "User controls and contact"
        },
        "body": {
          "ar": "تقدر تعدّل بياناتك وتحذف حسابك من الملف الشخصي. الحذف بيشيل حسابك وطلباتك وتعهداتك من السيرفر.",
          "en": "You can edit your details and delete your account from Profile. Deleting removes your account, requests and pledges from the server."
        }
      }
    ]
  },
  "terms": {
    "draft": true,
    "title": {
      "ar": "الشروط والأحكام",
      "en": "Terms and conditions"
    },
    "sections": [
      {
        "id": "use",
        "heading": {
          "ar": "الغرض من التطبيق",
          "en": "Purpose of the app"
        },
        "body": {
          "ar": "قطره دم بيساعد الناس تتواصل حول احتياجات التبرع بالدم. التطبيق مش بيتحقق من الطلبات ولا المتبرعين ولا التبرعات.",
          "en": "Damy helps people connect around blood donation needs. The app doesn't verify requests, donors or donations."
        }
      },
      {
        "id": "accuracy",
        "heading": {
          "ar": "المحتوى والاستخدام المسؤول",
          "en": "Content and responsible use"
        },
        "body": {
          "ar": "الطلبات والمنشورات بيكتبها المستخدمين. التطبيق مش بيراجعها ولا بيتأكد منها، ومفيش إبلاغ أو مراجعة جوه التطبيق لحد دلوقتي.",
          "en": "Requests and posts are written by users. The app does not review or verify them, and it has no in-app reporting or moderation yet."
        }
      },
      {
        "id": "medical",
        "heading": {
          "ar": "التنسيق مع المستشفى",
          "en": "Hospital coordination"
        },
        "body": {
          "ar": "التطبيق مش بيحدد لو حد ينفع يتبرع ولا أي فصيلة مناسبة. اتأكد من ده مع المستشفى. في الطوارئ تواصل مع المستشفى أو الإسعاف مباشرة.",
          "en": "The app does not decide whether anyone can donate or which blood type is suitable. Please confirm that with the hospital. In an emergency, contact the hospital or emergency services directly."
        }
      }
    ]
  },
  "faq": {
    "draft": false,
    "title": {
      "ar": "المساعدة والأسئلة الشائعة",
      "en": "Help and FAQ"
    },
    "sections": [
      {
        "id": "request",
        "heading": {
          "ar": "إزاي أعمل طلب؟",
          "en": "How do I create a request?"
        },
        "body": {
          "ar": "اضغط +، واختار الفصيلة وعدد الأكياس والمستشفى ودرجة الاستعجال، راجع وبعدين انشر. المتبرعين اللي بيتعهدوا بيشوفوا رقم تواصلك وممكن يتصلوا بيك أو يفتحوا محادثة واتساب. تقدر تعلّم الطلب إنه اتغطى أو تلغيه من طلباتي.",
          "en": "Tap +, choose the blood type, bag count, hospital and urgency, review, then publish. Donors who pledge can see your contact phone and can call you or open a WhatsApp chat. Mark the request fulfilled or cancel it from My requests."
        }
      },
      {
        "id": "donate",
        "heading": {
          "ar": "هل زر التبرع بيحجز تبرع؟",
          "en": "Does Donate reserve a donation?"
        },
        "body": {
          "ar": "اضغط \"هتبرع\" على الطلب علشان تتعهد. هيظهرلك رقم صاحب الطلب علشان تتصل وتتأكد. المستشفى هي اللي تقرر لو ينفع تتبرع. \"تبرعت\" هو تسجيل منك أنت بس.",
          "en": "Tap \"I will donate\" on a request to pledge. You get the requester's phone number and can call to confirm. The hospital decides whether you can donate. \"I donated\" is only your own record."
        }
      },
      {
        "id": "contact",
        "heading": {
          "ar": "التواصل مع الدعم",
          "en": "Contact support"
        },
        "body": {
          "ar": "مفيش قناة دعم جوه التطبيق لحد دلوقتي.",
          "en": "There is no support channel in the app yet."
        }
      }
    ]
  },
  "about": {
    "draft": false,
    "title": {
      "ar": "عن التطبيق",
      "en": "About the app"
    },
    "sections": [
      {
        "id": "about",
        "heading": {
          "ar": "قطره دم",
          "en": "Qatret Dam"
        },
        "body": {
          "ar": "قطره دم بيجمع طلبات الدم والمتبرعين في مكان واحد. التصميم عربي أولًا مع دعم الإنجليزية. التطبيق مش بيتحقق من التبرعات ولا بيدّي نصيحة طبية.",
          "en": "Damy brings blood requests and donors into one place. It is Arabic-first with English support. It does not verify donations or give medical advice."
        }
      }
    ]
  }
};
