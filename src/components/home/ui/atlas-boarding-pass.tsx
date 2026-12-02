import { ArrowRight, Plane } from 'lucide-react';

import styles from '@/components/home/ui/atlas-boarding-pass.module.css';
import { BoardingLink } from '@/components/home/ui/boarding-link';

export function AtlasBoardingPass() {
  return (
    <BoardingLink>
      <span className={styles.sheet} aria-hidden="true">
        <span className={styles.coupon}>
          <span className={styles.carrier}>
            <Plane />
            <strong lang="en">Travel Atlas</strong>
          </span>
          <span className={styles.destination}>
            <b className={styles.airport} lang="en">
              BCN
            </b>
            <span className={styles.city}>바르셀로나</span>
          </span>
          <span className={styles.stamp} lang="en">
            Boarded
          </span>
        </span>
        <span className={styles.stub} data-ticket-stub>
          <span className={styles.stubFace}>
            <span className={styles.barcode} data-ticket-barcode />
            <span className={styles.action}>
              탑승 <ArrowRight />
            </span>
          </span>
        </span>
      </span>
    </BoardingLink>
  );
}
