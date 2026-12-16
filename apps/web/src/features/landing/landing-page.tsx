import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Camera, GlassWater, Plus, Users } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/layout/public-layout';
import { QuickLogSuggestion } from '@/features/quick-log/suggestion';
import { EventCard } from '@/features/events/event-card';
import { NightPreview } from './night-preview';
import publicStyles from '@/components/layout/public-pages.module.css';
import styles from './landing.module.css';

const questions = [
  {
    question: 'Do I need an account?',
    answer:
      'Quick Log works without one. Create an account to sync your logs across devices, plan shared nights and revisit your history.',
  },
  {
    question: 'What counts as a chaser?',
    answer:
      'A non-alcoholic follow-up, like water, soda or juice. dwd keeps chasers separate from your drink count.',
  },
  {
    question: 'Where are my logs saved?',
    answer:
      'Guest logs stay in this browser on this device. Clearing browser data can remove them. Signed-in logs sync to your account.',
  },
  {
    question: 'Can dwd tell me if I can drive?',
    answer:
      'No. A drink count cannot determine sobriety or driving safety. Arrange a safe way home. Never use dwd to decide whether to drive.',
  },
];

export function LandingPage() {
  return (
    <div className={publicStyles['page']}>
      <PublicHeader />
      <main id="main-content" className={styles['landing']}>
        <div id="landing-intro">
          <section className={styles['hero']} aria-labelledby="landing-heading">
            <div className={styles['heroCopy']}>
              <h1 id="landing-heading">
                Your night.
                <br />
                <em>Your own pace.</em>
              </h1>
              <p className={styles['intro']}>
                Log drinks and chasers without an account. Sign up to plan nights and share photos
                with friends.
              </p>
              <div className={styles['heroActions']}>
                <Link className="button button-primary" href="/quick-log?scope=guest">
                  Log now <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link className={styles['signupLink']} href="/signup">
                  Get started
                </Link>
              </div>
              <p className={styles['storeNote']}>Coming soon to the App Store and Google Play.</p>
            </div>
            <div className={styles['heroPhoto']}>
              <Image
                src="/dwd/cafe-table.webp"
                alt="A ruby hibiscus drink and lime water on a café table."
                fill
                preload
                sizes="(max-width: 700px) 92vw, (max-width: 1280px) 46vw, 580px"
              />
            </div>
          </section>
          <section id="how-it-works" className={styles['howSection']} aria-labelledby="how-heading">
            <div>
              <h2 id="how-heading">How it works</h2>
              <ul className={styles['steps']}>
                <li>
                  <GlassWater aria-hidden="true" />
                  <div>
                    <h3>Quick Log</h3>
                    <p>
                      Tap the circle for a drink or Chaser for water, juice or soda. Undo reverses
                      the last tap.
                    </p>
                  </div>
                </li>
                <li>
                  <Users aria-hidden="true" />
                  <div>
                    <h3>Shared nights</h3>
                    <p>Invite friends with a link. Everyone keeps their own count.</p>
                  </div>
                </li>
                <li>
                  <Camera aria-hidden="true" />
                  <div>
                    <h3>History</h3>
                    <p>Open a past night to see your entries and the group’s photos.</p>
                  </div>
                </li>
              </ul>
              <Link className={styles['inlineLink']} href="/signup">
                Plan a night <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <NightPreview />
          </section>
        </div>
        <section className={styles['eventsSection']} aria-labelledby="landing-events">
          <div className={styles['eventHeading']}>
            <h2 id="landing-events">Event photos</h2>
            <Link className={styles['inlineLink']} href="/events">
              All events <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <EventCard />
        </section>
        <section
          id="questions"
          className={styles['questionsSection']}
          aria-labelledby="questions-heading"
        >
          <div>
            <h2 id="questions-heading">Questions</h2>
            <Link className={styles['inlineLink']} href="/support">
              Contact support <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <div className={styles['questions']}>
            {questions.map(({ question, answer }) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={19} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <PublicFooter />
      <QuickLogSuggestion afterId="landing-intro" />
    </div>
  );
}
